import { applyChange, changeSchema, emptyLedger, ledgerSchema, type Change, type Ledger, type Mode } from "./ledger"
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

export async function saveBrowser(mode: BrowserMode, change: Change, now: Date) {
  function write() {
    const source = mode === "demo" ? sessionStorage : localStorage
    const current = readBrowser(mode, now)
    const updated = applyChange(current, changeSchema.parse(change))
    source.setItem(keys[mode], JSON.stringify(updated))
    return updated
  }
  if (mode === "local" && navigator.locks) return navigator.locks.request(keys.local, write)
  return write()
}

export function clearBrowser(mode: BrowserMode, now: Date) {
  const updated = mode === "demo" ? demoLedger(now) : emptyLedger()
  const source = mode === "demo" ? sessionStorage : localStorage
  source.setItem(keys[mode], JSON.stringify(updated))
  return updated
}

export type Workspace = {
  mode: Mode
  data: Ledger
  userId?: string
  email?: string
}

export async function loadWorkspace(synced: boolean, forceAccount: boolean): Promise<Workspace> {
  if (synced) {
    const response = await fetch("/api/ledger", { cache: "no-store" })
    if (response.ok) {
      const { ledger, userId, email } = await response.json()
      return { data: ledger, userId, email, mode: "account" }
    }
    if (response.status !== 401 || forceAccount) {
      throw new Error(response.status === 401 ? "Sign in to open your account." : "Your account could not be loaded. Check your connection and retry.")
    }
  }
  const mode = localStorage.getItem(modeKey) === "local" ? "local" : "demo"
  return { data: readBrowser(mode, new Date()), mode }
}

export async function storeChange(workspace: Workspace, change: Change): Promise<Ledger> {
  const parsed = changeSchema.safeParse(change)
  if (!parsed.success) throw new Error("Check the descriptions, amounts and dates.")
  if (workspace.mode !== "account") return saveBrowser(workspace.mode, parsed.data, new Date())
  const updated = applyChange(workspace.data, parsed.data)
  const response = await fetch("/api/ledger", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ userId: workspace.userId, change: parsed.data }),
  })
  if (!response.ok) {
    const error = await response.json().catch(() => ({}))
    throw new Error(error.error || "Could not confirm the change. Check your connection.")
  }
  return updated
}
