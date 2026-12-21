import { applyChange, changeSchema, emptyLedger, expenseSchema, goalSchema, hasFinancialRecords, ledgerSchema, type Change, type Expense, type Goal, type Ledger, type Mode } from "./ledger"
import { parseBackup, type Backup } from "./backup"
import { z } from "zod"
import { requestScope } from "./coach/network"
import { demoLedger } from "./demo"

const keys = { local: "habitcoach.local.v1", demo: "habitcoach.demo.v1" }
type BrowserMode = Exclude<Mode, "account">
export const modeKey = "habitcoach.view.v1"
export function storageKey(mode: BrowserMode) {
  return keys[mode]
}

export function readBrowser(mode: BrowserMode, now: Date) {
  const source = mode === "demo" ? sessionStorage : localStorage
  const value = source.getItem(keys[mode])
  if (value !== null) {
    try {
      return ledgerSchema.parse(JSON.parse(value))
    } catch {
      throw new Error("This browser’s saved records could not be read. Your copy has been left intact.")
    }
  }
  const initial = mode === "demo" ? demoLedger(now) : emptyLedger()
  source.setItem(keys[mode], JSON.stringify(initial))
  return initial
}

export function preimage(data: Ledger, change: Change): Expense | Goal | undefined {
  if (change.type === "editExpense" || change.type === "deleteExpense") {
    const id = change.type === "editExpense" ? change.expense.id : change.id
    return data.expenses.find(e => e.id === id)
  }
  if (change.type === "editGoal" || change.type === "deleteGoal") {
    const id = change.type === "editGoal" ? change.goal.id : change.id
    return data.goals.find(g => g.id === id)
  }
}

function checkPreimage(data: Ledger, change: Change, expected?: Expense | Goal) {
  if (!["editExpense", "deleteExpense", "editGoal", "deleteGoal"].includes(change.type)) return
  const current = preimage(data, change)
  const schema = change.type === "editExpense" || change.type === "deleteExpense" ? expenseSchema : goalSchema
  if (!current || !expected || JSON.stringify(schema.parse(current)) !== JSON.stringify(schema.parse(expected))) {
    throw new Error("This record changed. Reload or close and reopen the editor to review the latest version.")
  }
}

export async function saveBrowser(mode: BrowserMode, change: Change, now: Date, expected?: Expense | Goal) {
  function write() {
    const source = mode === "demo" ? sessionStorage : localStorage
    const current = readBrowser(mode, now)
    checkPreimage(current, change, expected)
    const updated = applyChange(current, changeSchema.parse(change))
    source.setItem(keys[mode], JSON.stringify(updated))
    return updated
  }
  if (mode === "local" && navigator.locks) return navigator.locks.request(keys.local, write)
  return write()
}

export async function clearBrowser(mode: BrowserMode, now: Date) {
  function clear() {
    const updated = mode === "demo" ? demoLedger(now) : emptyLedger()
    const source = mode === "demo" ? sessionStorage : localStorage
    source.setItem(keys[mode], JSON.stringify(updated))
    return updated
  }
  return mode === "local" && navigator.locks ? navigator.locks.request(keys.local, clear) : clear()
}

// Restore is deliberately local-only and empty-ledger-only. In browsers that
// support Web Locks this shares the same lock as ordinary local mutations.
export async function restoreBrowser(backup: Backup, now: Date) {
  const data = parseBackup(JSON.stringify(backup)).ledger
  function restore() {
    const existing = readBrowser("local", now)
    if (hasFinancialRecords(existing)) throw new Error("Restore requires an empty device ledger. Export the existing records first.")
    localStorage.setItem(keys.local, JSON.stringify(data))
    return data
  }
  return navigator.locks ? navigator.locks.request(keys.local, restore) : restore()
}

export type Workspace = {
  mode: Mode
  data: Ledger
  userId?: string
  email?: string
}

export class WorkspaceLoadError extends Error {
  constructor(message: string, public readonly status: number) { super(message) }
}

const accountWorkspace = z.object({
  ledger: ledgerSchema, userId: z.uuid(), email: z.string().optional(),
})

export async function loadWorkspace(synced: boolean, forceAccount: boolean): Promise<Workspace> {
  if (synced) {
    const scope = requestScope([], 20_000)
    try {
      const response = await fetch("/api/ledger", { cache: "no-store", signal: scope.signal })
      if (response.ok) {
        const parsed = accountWorkspace.safeParse(await response.json())
        if (!parsed.success) throw new Error("The account returned unreadable data. Nothing was replaced.")
        const { ledger, userId, email } = parsed.data
        return { data: ledger, userId, email, mode: "account" }
      }
      if (response.status !== 401 || forceAccount) {
        throw new WorkspaceLoadError(response.status === 401 ? "Sign in to open your account." : "Your account could not be loaded. Check your connection and retry.", response.status)
      }
    } finally { scope.close() }
  }
  const mode = localStorage.getItem(modeKey) === "local" ? "local" : "demo"
  return { data: readBrowser(mode, new Date()), mode }
}

export async function storeChange(workspace: Workspace, change: Change, expected = preimage(workspace.data, change)): Promise<Ledger> {
  const parsed = changeSchema.safeParse(change)
  if (!parsed.success) throw new Error("Check the descriptions, amounts and dates.")
  if (workspace.mode !== "account") return saveBrowser(workspace.mode, parsed.data, new Date(), expected)
  checkPreimage(workspace.data, parsed.data, expected)
  const updated = applyChange(workspace.data, parsed.data)
  const scope = requestScope([], 25_000)
  try {
    const response = await fetch("/api/ledger", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: workspace.userId, change: parsed.data, expected }),
      signal: scope.signal,
    })
    if (!response.ok) {
      const error = await response.json().catch(() => ({}))
      throw new WorkspaceLoadError(typeof error.error === "string" ? error.error : "Could not confirm the change. Check your connection.", response.status)
    }
    return updated
  } finally { scope.close() }
}
