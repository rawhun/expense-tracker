import { z } from "zod"
import { expenseSchema, goalSchema, changeSchema } from "../ledger"
import { loopback } from "./auth-policy"

// A request already has to verify the signed-in user and RLS. This adds an
// independent browser-origin check for credentialed mutations.
export function sameOriginMutation(request: Request): boolean {
  const url = new URL(request.url)
  const host = request.headers.get("host") || url.host
  const protocol = request.headers.get("x-forwarded-proto") === "https" ? "https:" : url.protocol
  const origin = request.headers.get("origin")
  const site = request.headers.get("sec-fetch-site")
  return (protocol === "https:" || (protocol === "http:" && loopback(host))) &&
    origin === protocol + "//" + host && (!site || site === "same-origin")
}

// UTF-8 worst case for a 20-line split with maximally sized text.
export const maxLedgerBytes = 160 * 1024

export async function readLedgerJSON(request: Request): Promise<{ status: 200; value: unknown } | { status: 400 | 413 }> {
  if (Number(request.headers.get("content-length")) > maxLedgerBytes) return { status: 413 }
  const reader = request.body?.getReader()
  if (!reader) return { status: 400 }
  const decoder = new TextDecoder("utf-8", { fatal: true })
  let bytes = 0
  let body = ""
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      bytes += value.byteLength
      if (bytes > maxLedgerBytes) {
        await reader.cancel().catch(() => undefined)
        return { status: 413 }
      }
      body += decoder.decode(value, { stream: true })
    }
    return { status: 200, value: JSON.parse(body + decoder.decode()) as unknown }
  } catch { return { status: 400 } }
  finally { reader.releaseLock() }
}

export const ledgerRequest = z.strictObject({
  userId: z.uuid(),
  change: changeSchema,
  expected: z.union([expenseSchema, goalSchema]).optional(),
}).superRefine((value, ctx) => {
  const { change, expected } = value
  const expense = change.type === "editExpense" || change.type === "deleteExpense"
  const goal = change.type === "editGoal" || change.type === "deleteGoal"
  if (!expense && !goal) {
    if (expected !== undefined) ctx.addIssue({ code: "custom", message: "Unexpected previous record." })
    return
  }
  const id = change.type === "editExpense" ? change.expense.id :
    change.type === "editGoal" ? change.goal.id : change.id
  const schema = expense ? expenseSchema : goalSchema
  if (!expected || !schema.safeParse(expected).success || expected.id !== id ||
    (change.type === "editGoal" && (!("saved" in expected) || expected.saved !== change.previous))) {
    ctx.addIssue({ code: "custom", message: "Reload the record before making changes." })
  }
})

export type LedgerRequest = z.infer<typeof ledgerRequest>
