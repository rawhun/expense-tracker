import { NextResponse } from "next/server"
import { z } from "zod"
import { isAuthRetryableFetchError, isAuthSessionMissingError, isAuthRefreshDiscardedError } from "@supabase/supabase-js"
import { createClient } from "@/lib/supabase/server"
import { canSignIn } from "@/lib/supabase/config"
import { budgetSchema, currencies, expenseSchema, goalSchema, ledgerSchema, type Ledger } from "@/lib/ledger"
import { allPages, readExpense, readGoal, writeExpense, writeGoal, type ExpenseRecord, type GoalRecord } from "@/lib/transactions"
import { privateHeaders } from "@/lib/supabase/auth-policy"
import { ledgerRequest, readLedgerJSON, sameOriginMutation, type LedgerRequest } from "@/lib/supabase/ledger-policy"

export const dynamic = "force-dynamic"

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: privateHeaders })
}

async function session() {
  if (!canSignIn) return null
  const db = await createClient()
  const { data: { user }, error } = await db.auth.getUser()
  if (error) {
    // Transport errors and rate limits must not masquerade as a sign-out.
    // A client could otherwise show the device ledger after a server outage.
    if (isAuthRetryableFetchError(error) || isAuthRefreshDiscardedError(error) ||
      error.status === 429 || (error.status ?? 0) >= 500) throw error
    if (isAuthSessionMissingError(error) || [400, 401, 403].includes(error.status ?? 0)) return null
    throw error
  }
  if (!user) return null
  return { db, user }
}

type Session = NonNullable<Awaited<ReturnType<typeof session>>>
const signedOut = () => json({ error: "Sign in again to access your records." }, 401)
const conflict = () => json({ error: "The record has changed. Reload to check the latest version." }, 409)
const expenseColumns = "id,amount,merchant,category,payment_method,notes,is_recurring,is_impulse,date"
const goalColumns = "id,title,current_amount,target_amount,deadline"

async function loadProfile({ db, user }: Session) {
  const { data, error } = await db.from("users").select("name, currency").eq("id", user.id).maybeSingle()
  if (error) throw error
  if (data) return data
  // First verified visit provisions the profile. Concurrent logins cannot replace it.
  const profile = { id: user.id, email: user.email, name: typeof user.user_metadata.name === "string" ? user.user_metadata.name.slice(0, 80) : "", currency: "INR" }
  const created = await db.from("users").upsert(profile, { onConflict: "id", ignoreDuplicates: true })
  if (created.error) throw created.error
  const result = await db.from("users").select("name, currency").eq("id", user.id).single()
  if (result.error) throw result.error
  return result.data
}

export async function GET() {
  try {
    const auth = await session()
    if (!auth) return signedOut()
    const { db, user } = auth
    const [profile, expenses, goals] = await Promise.all([
      loadProfile(auth),
      allPages(async (from, to) => {
        const { data, error } = await db.from("expenses")
          .select(expenseColumns)
          .eq("user_id", user.id).order("date", { ascending: false }).order("id").range(from, to)
        if (error) throw error
        return data.map(readExpense)
      }),
      allPages(async (from, to) => {
        const { data, error } = await db.from("goals")
          .select(goalColumns)
          .eq("user_id", user.id).order("created_at", { ascending: false }).order("id").range(from, to)
        if (error) throw error
        return data.map(readGoal)
      }),
    ])
    const budget = budgetSchema.safeParse(user.user_metadata.monthly_budget)
    const ledger: Ledger = {
      expenses, goals, budget: budget.success ? budget.data : null,
      settings: {
        name: profile.name ?? "",
        currency: z.enum(currencies).catch("INR").parse(profile.currency),
      },
    }
    return json({ ledger: ledgerSchema.parse(ledger), userId: user.id, email: user.email })
  } catch {
    return json({ error: "Could not load your records. Try again." }, 503)
  }
}

// Compare the server snapshot with the client's expected preimage. Then
// include every mutable DB field in the actual UPDATE/DELETE predicate so
// another tab cannot change it between this read and mutation.
function samePreimage(actual: unknown, expected: unknown) {
  return JSON.stringify(actual) === JSON.stringify(expected)
}

async function currentExpense({ db, user }: Session, id: string, expected: LedgerRequest["expected"]): Promise<ExpenseRecord | null> {
  const { data, error } = await db.from("expenses").select(expenseColumns)
    .eq("id", id).eq("user_id", user.id).maybeSingle()
  if (error) throw error
  return data && samePreimage(expenseSchema.parse(readExpense(data)), expected) ? data : null
}

async function currentGoal({ db, user }: Session, id: string, expected: LedgerRequest["expected"]): Promise<GoalRecord | null> {
  const { data, error } = await db.from("goals").select(goalColumns)
    .eq("id", id).eq("user_id", user.id).maybeSingle()
  if (error) throw error
  return data && samePreimage(goalSchema.parse(readGoal(data)), expected) ? data : null
}

function unchanged<T extends {
  eq: (column: string, value: number | string | boolean) => T
  is: (column: string, value: null) => T
}>(query: T, values: Record<string, number | string | boolean | null>): T {
  for (const [column, value] of Object.entries(values)) {
    if (column === "id") continue
    query = value === null ? query.is(column, null) : query.eq(column, value)
  }
  return query
}

async function save(auth: Session, { change, expected }: LedgerRequest) {
  const { db, user } = auth
  const uid = user.id
  switch (change.type) {
    case "addExpenses": {
      // One Postgres statement commits all lines or none. Reusing client IDs on
      // retry makes a lost HTTP response safe without overwriting an older row.
      const rows = change.expenses.map(e => ({ id: e.id, user_id: uid, ...writeExpense(e) }))
      const { data, error } = await db.from("expenses").insert(rows).select("id")
      if (error?.code === "23505") return conflict()
      if (error) throw error
      if (data.length !== rows.length) return conflict()
      break
    }
    case "editExpense": {
      const current = await currentExpense(auth, change.expense.id, expected)
      if (!current) return conflict()
      const query = db.from("expenses").update(writeExpense(change.expense))
        .eq("id", change.expense.id).eq("user_id", uid)
      const { data, error } = await unchanged(query, current).select("id").maybeSingle()
      if (error) throw error
      if (!data) return conflict()
      break
    }
    case "deleteExpense": {
      const current = await currentExpense(auth, change.id, expected)
      if (!current) return conflict()
      const query = db.from("expenses").delete().eq("id", change.id).eq("user_id", uid)
      const { data, error } = await unchanged(query, current).select("id").maybeSingle()
      if (error) throw error
      if (!data) return conflict()
      break
    }
    case "deleteGoal": {
      const current = await currentGoal(auth, change.id, expected)
      if (!current) return conflict()
      const query = db.from("goals").delete().eq("id", change.id).eq("user_id", uid)
      const { data, error } = await unchanged(query, current).select("id").maybeSingle()
      if (error) throw error
      if (!data) return conflict()
      break
    }
    case "addGoal": {
      const { data, error } = await db.from("goals")
        .insert({ id: change.goal.id, user_id: uid, ...writeGoal(change.goal) }).select("id").single()
      if (error?.code === "23505") return conflict()
      if (error) throw error
      if (!data) return conflict()
      break
    }
    case "editGoal": {
      const current = await currentGoal(auth, change.goal.id, expected)
      if (!current) return conflict()
      const query = db.from("goals").update(writeGoal(change.goal)).eq("id", change.goal.id).eq("user_id", uid)
      const { data, error } = await unchanged(query, current).select("id").maybeSingle()
      if (error) throw error
      if (!data) return conflict()
      break
    }
    case "settings": {
      const profile = await loadProfile(auth)
      if (profile.currency !== change.settings.currency) {
        const [expense, goal] = await Promise.all([
          db.from("expenses").select("id").eq("user_id", uid).limit(1),
          db.from("goals").select("id").eq("user_id", uid).limit(1),
        ])
        if (expense.error) throw expense.error
        if (goal.error) throw goal.error
        if (expense.data.length || goal.data.length || budgetSchema.safeParse(user.user_metadata.monthly_budget).success) {
          return json({ error: "Currency can only change while the account ledger is empty." }, 409)
        }
      }
      const query = db.from("users").update(change.settings).eq("id", uid)
      const { data, error } = await (profile.currency === null ? query.is("currency", null) : query.eq("currency", profile.currency))
        .select("id").maybeSingle()
      if (error) throw error
      if (!data) return conflict()
      break
    }
    case "budget": {
      const { error } = await db.auth.updateUser({ data: { monthly_budget: change.budget } })
      if (error) throw error
      break
    }
  }
  return json({ ok: true })
}

export async function POST(request: Request) {
  if (!sameOriginMutation(request)) return json({ error: "Use HabitCoach from this site." }, 403)
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return json({ error: "Expected JSON." }, 415)
  }
  const body = await readLedgerJSON(request)
  if (body.status !== 200) return json({ error: body.status === 413 ? "Request too large." : "Expected valid JSON." }, body.status)
  const parsed = ledgerRequest.safeParse(body.value)
  if (!parsed.success) return json({ error: "Check the amounts, dates and descriptions." }, 400)
  try {
    const auth = await session()
    if (!auth || auth.user.id !== parsed.data.userId) return signedOut()
    return await save(auth, parsed.data)
  } catch {
    return json({ error: "Could not confirm the change. Check your connection and reload before retrying." }, 503)
  }
}
