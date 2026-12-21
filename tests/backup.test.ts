import test from "node:test"
import assert from "node:assert/strict"
import { createBackup, parseBackup } from "../lib/backup"
import { applyChange, emptyLedger, type Expense } from "../lib/ledger"
import { storeChange, loadWorkspace, WorkspaceLoadError } from "../lib/storage"

const date = new Date("2026-12-19T12:00:00Z")
const record: Expense = {
  id: "b9fa6d69-2bb6-4227-aca9-0fee14fb965a", amount: 35050, label: "Coffee",
  category: "Food & Drinks", date: date.toISOString(), payment: "UPI",
  note: "", recurring: false, impulse: false,
}
const data = { ...emptyLedger(), expenses: [record] }

test("full backup round trips every ledger field without account credentials", () => {
  const ledger = { ...data, budget: { limit: 600000, category: null }, settings: { name: "Fixture", currency: "INR" as const },
    goals: [{ id: crypto.randomUUID(), title: "Trip", target: 50000, saved: 20000, deadline: null }] }
  const backup = createBackup(ledger, "account", date)
  assert.deepEqual(parseBackup(JSON.stringify(backup)).ledger, ledger)
  assert.deepEqual(Object.keys(backup).sort(), ["exportedAt", "format", "ledger", "source", "version"])
})

test("invalid, demo, duplicated or unsupported backups are rejected", () => {
  const base = createBackup(data, "local", date)
  for (const item of [
    { ...base, version: 2 }, { ...base, source: "demo" },
    { ...base, ledger: { ...data, expenses: [record, record] } },
    { ...base, ledger: { ...data, expenses: [{ ...record, amount: 1.1 }] } },
    { ...base, ledger: { ...data, settings: { currency: "BTC", name: "" } } },
    { ...base, token: "placeholder" },
  ]) assert.throws(() => parseBackup(JSON.stringify(item)))
  assert.throws(() => parseBackup("{not json"), /valid/)
})

test("currency is locked after any expense, goal or budget but names remain editable", () => {
  const usd = { type: "settings" as const, settings: { currency: "USD" as const, name: "Fixture" } }
  assert.equal(applyChange(emptyLedger(), usd).settings.currency, "USD")
  for (const ledger of [data, { ...emptyLedger(), budget: { category: null, limit: 100 } },
    { ...emptyLedger(), goals: [{ id: record.id, title: "Trip", target: 100, saved: 0, deadline: null }] }]) {
    assert.throws(() => applyChange(ledger, usd), /locked/)
    assert.equal(applyChange(ledger, { ...usd, settings: { ...usd.settings, currency: "INR" } }).settings.name, "Fixture")
  }
})

test("account edits send the editor preimage and reject stale edits before the network", async t => {
  const userId = crypto.randomUUID()
  const send = t.mock.method(globalThis, "fetch", async () => Response.json({ ok: true }))
  const workspace = { mode: "account" as const, userId, data }
  const change = { type: "editExpense" as const, expense: { ...record, label: "Tea" } }
  await assert.rejects(storeChange(workspace, change, { ...record, label: "Stale" }), /changed/)
  assert.equal(send.mock.callCount(), 0)
  const next = await storeChange(workspace, change, record)
  const [, options] = send.mock.calls[0].arguments as unknown as [string, RequestInit]
  assert.deepEqual(JSON.parse(String(options.body)), { userId, change, expected: record })
  assert.equal(next.expenses[0].label, "Tea")
})

test("account responses distinguish sign-out from transient failure and reject invalid payloads", async t => {
  const send = t.mock.method(globalThis, "fetch", async () => Response.json({}, { status: 503 }))
  await assert.rejects(loadWorkspace(true, true), (e: unknown) => e instanceof WorkspaceLoadError && e.status === 503)
  send.mock.mockImplementation(async () => Response.json({}, { status: 401 }))
  await assert.rejects(loadWorkspace(true, true), (e: unknown) => e instanceof WorkspaceLoadError && e.status === 401)
  send.mock.mockImplementation(async () => Response.json({ userId: "bad", ledger: data }))
  await assert.rejects(loadWorkspace(true, true), /unreadable/)
  send.mock.mockImplementation(async () => Response.json({ userId: crypto.randomUUID(), ledger: data, email: "test@example.test" }))
  assert.equal((await loadWorkspace(true, true)).mode, "account")
})
