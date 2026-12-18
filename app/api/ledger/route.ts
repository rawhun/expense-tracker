import { NextResponse } from "next/server"
import { z } from "zod"
import { createClient } from "@/lib/supabase/server"
import { canSignIn } from "@/lib/supabase/config"
import { budgetSchema, changeSchema, currencies, decimal, type Change, type Ledger } from "@/lib/ledger"
import { allPages, readExpense, readGoal, writeExpense, writeGoal } from "@/lib/transactions"

export const dynamic = "force-dynamic"

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } })
}

async function session() {
  if (!canSignIn) return null
  const db = await createClient()
  const { data: { user }, error } = await db.auth.getUser()
  if (error || !user) return null
  return { db, user }
}

type Session = NonNullable<Awaited<ReturnType<typeof session>>>
const signedOut = () => json({ error: "Sign in again to access your records." }, 401)
const conflict = () => json({ error: "The record has changed. Reload to check the latest version." }, 409)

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
          .select("id,amount,merchant,category,payment_method,notes,is_recurring,is_impulse,date")
          .eq("user_id", user.id).order("date", { ascending: false }).order("id").range(from, to)
        if (error) throw error
        return data.map(readExpense)
      }),
      allPages(async (from, to) => {
        const { data, error } = await db.from("goals")
          .select("id,title,current_amount,target_amount,deadline")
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
    return json({ ledger, userId: user.id, email: user.email })
  } catch {
    return json({ error: "Could not load your records. Try again." }, 503)
  }
}

async function save({ db, user }: Session, change: Change) {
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
      const { data, error } = await db.from("expenses").update(writeExpense(change.expense))
        .eq("id", change.expense.id).eq("user_id", uid).select("id").maybeSingle()
      if (error) throw error
      if (!data) return conflict()
      break
    }
    case "deleteExpense":
    case "deleteGoal": {
      const table = change.type === "deleteExpense" ? "expenses" : "goals"
      const { data, error } = await db.from(table).delete()
        .eq("id", change.id).eq("user_id", uid).select("id").maybeSingle()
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
      const { data, error } = await db.from("goals").update(writeGoal(change.goal))
        .eq("id", change.goal.id).eq("user_id", uid).eq("current_amount", decimal(change.previous))
        .select("id").maybeSingle()
      if (error) throw error
      if (!data) return conflict()
      break
    }
    case "settings": {
      const { data, error } = await db.from("users").update(change.settings)
        .eq("id", uid).select("id").maybeSingle()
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

const requestSchema = z.object({ userId: z.uuid(), change: changeSchema })

export async function POST(request: Request) {
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json") {
    return json({ error: "Expected JSON." }, 415)
  }
  const parsed = requestSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return json({ error: "Check the amounts, dates and descriptions." }, 400)
  try {
    const auth = await session()
    if (!auth || auth.user.id !== parsed.data.userId) return signedOut()
    return await save(auth, parsed.data.change)
  } catch {
    return json({ error: "Could not confirm the change. Check your connection and reload before retrying." }, 503)
  }
}
