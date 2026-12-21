import { test } from "node:test"
import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { applyChange, cents, changeSchema, decimal, emptyLedger, ledgerSchema, maxAmount, money, sum, type Expense, type Goal } from "../lib/ledger"
import { editDraft, quickDraft } from "../lib/quick-entry"
import { dayKey, expenseInstant, localDay } from "../lib/calendar"
import { readExpense, writeExpense, readGoal, writeGoal, expenseCSV, allPages } from "../lib/transactions"
import { generatedLedger } from "./fixtures/ledger"
import { storeChange } from "../lib/storage"

const today = new Date(2026, 0, 1, 0, 12)
const entry = (input: string) => quickDraft(input, today, "INR", [])
const expense = (overrides: Partial<Expense> = {}): Expense => ({
  id: randomUUID(), amount: 5500, date: today.toISOString(), label: "Bus", category: "Transport",
  payment: "Cash", note: "", recurring: false, impulse: false, ...overrides,
})

test("Indian and Western groups and decimal units round trip exactly", () => {
  for (const value of ["1,23,456.78", "123,456.78", "123456.78"]) assert.equal(cents(value), 12345678)
  for (const value of ["", "-50", "1e9", "NaN", "1.234", "15,10", "1,1,000", "10000000000"]) {
    assert.equal(cents(value), null)
  }
  assert.equal(cents("0"), 0)
  assert.equal(cents("0.01"), 1)
  assert.equal(cents("0.1")! + cents("0.2")!, 30)
  assert.equal(decimal(maxAmount), "9999999999.99")
  assert.equal(money(10000000, "INR"), "₹1,00,000")
  assert.equal(money(123456, "USD"), "$1,234.56")
})

test("quick entry understands a merchant, currency, day, method and exact category history", () => {
  const draft = entry("Paid Rs. 180.50 for Uber yesterday via UPI")
  assert.equal(draft.date, "2025-12-31")
  assert.equal(draft.payment, "UPI")
  assert.equal(draft.lines[0].amount, "180.50")
  assert.equal(draft.lines[0].label, "Uber")
  assert.equal(draft.lines[0].category, "Transport")
  assert.equal(entry("Spent ₹1,24,500 on MacBook").lines[0].amount, "124500.00")
  const known = quickDraft("bus 35", today, "INR", [expense({ category: "Commute" })])
  assert.equal(known.lines[0].category, "Commute")
  assert.equal(entry("Chocolate 5").lines[0].category, "Other")
  assert.equal(entry("steak 700").lines[0].category, "Other")
  assert.equal(entry("Shopping 1500").impulse, false)
})

test("a receipt total is preserved without guessing individual prices", () => {
  const draft = entry("Spent ₹350 on tea, cigarettes and chips")
  assert.equal(draft.total, "350.00")
  assert.deepEqual(draft.lines.map(l => l.label), ["Tea", "Cigarettes", "Chips"])
  assert.deepEqual(draft.lines.map(l => l.amount), ["", "", ""])
  const priced = entry("Tea 30, cigarettes 220 and chips ₹100")
  assert.equal(priced.total, "")
  assert.deepEqual(priced.lines.map(l => l.amount), ["30.00", "220.00", "100.00"])
})

test("incomplete or ambiguous input requires a correction", () => {
  for (const text of ["Dinner", "€50 lunch", "-500 rent", "Tea 12.344", "0 lunch", "2 coffees 200", "lunch 1.5.0"]) {
    assert.equal(entry(text).lines[0].amount, "", text)
  }
  assert.equal(entry("spent 350").lines[0].label, "")
  assert.equal(entry("350").lines[0].amount, "350.00")
  assert.match(entry("coffee $23").hint!, /currency/)
})

test("a valid split is atomic, editable and retry-safe", () => {
  const lines = [expense({ amount: 3000 }), expense({ amount: 22000 }), expense({ amount: 10000 })]
  const raw = { type: "addExpenses", total: 35000, expenses: lines }
  const copy = changeSchema.parse(raw)
  assert.equal(changeSchema.safeParse({ ...raw, total: 35001 }).success, false)
  assert.equal(changeSchema.safeParse({ ...raw, expenses: [lines[0], lines[0]], total: null }).success, false)
  const blank = emptyLedger()
  const added = applyChange(blank, copy)
  assert.equal(blank.expenses.length, 0)
  assert.equal(sum(added.expenses), 35000)
  assert.throws(() => applyChange(added, copy), /changed/)
  const edited = applyChange(added, { type: "editExpense", expense: { ...lines[0], amount: 3099 } })
  assert.equal(sum(edited.expenses), 35099)
  const removed = applyChange(edited, { type: "deleteExpense", id: lines[0].id })
  assert.equal(sum(removed.expenses), 32000)
  assert.throws(() => applyChange(removed, { type: "editExpense", expense: lines[0] }), /changed/)
})

test("reject invalid amounts, missing labels, invalid dates and forged fields", () => {
  const raw = { type: "addExpenses", total: null }
  for (const bad of [{ amount: 0 }, { amount: 1.25 }, { amount: -1 }, { amount: maxAmount + 1 },
    { date: "2024-02-30T00:00:00.000Z" }, { label: " " }, { category: "" }, { note: "a".repeat(1001) }]) {
    assert.equal(changeSchema.safeParse({ ...raw, expenses: [expense(bad)] }).success, false)
  }
  assert.equal(changeSchema.safeParse({ ...raw, expenses: [] }).success, false)
  assert.equal(changeSchema.safeParse({ ...raw, expenses: Array.from({ length: 21 }, () => expense()) }).success, false)
  const clean = changeSchema.parse({ ...raw, expenses: [{ ...expense(), user_id: "ignored" }] })
  assert.ok(clean.type === "addExpenses" && !("user_id" in clean.expenses[0]))
  assert.equal(changeSchema.safeParse({ type: "settings", settings: { name: "", currency: "USD;?" } }).success, false)
})

test("goal updates use the last known balance and reject stale changes", () => {
  const original: Goal = { id: randomUUID(), title: "Trip", saved: 10, target: 300, deadline: "2026-04-01" }
  const added = applyChange(emptyLedger(), { type: "addGoal", goal: original })
  const update = { type: "editGoal" as const, previous: 10, goal: { ...original, saved: 100 } }
  const updated = applyChange(added, update)
  assert.equal(updated.goals[0].saved, 100)
  assert.throws(() => applyChange(updated, update), /changed/)
  assert.equal(applyChange(updated, { type: "deleteGoal", id: original.id }).goals.length, 0)
})

test("edits preserve original timestamps and nullable database fields", () => {
  const row = expense()
  const date = editDraft(row).date
  assert.equal(date, "2026-01-01")
  assert.equal(expenseInstant(date, new Date(2026, 3, 10), row.date), row.date)
  assert.equal(dayKey(new Date(expenseInstant("2025-12-25", today))), "2025-12-25")
  assert.deepEqual(readExpense({ id: row.id, ...writeExpense(row) }), row)
  const legacy = readExpense({ id: row.id, ...writeExpense(row), merchant: null, payment_method: null, notes: null })
  assert.equal(legacy.label, "Transport")
  assert.equal(legacy.payment, "")
  const goal = { id: randomUUID(), title: "Rent", saved: 199, target: 200, deadline: "2027-01-01" }
  assert.deepEqual(readGoal({ id: goal.id, ...writeGoal(goal) }), goal)
  assert.equal(writeGoal(goal).status, "active")
  assert.equal(writeGoal({ ...goal, saved: 200 }).status, "completed")
})

test("CSV keeps local dates, escapes quotes and prevents spreadsheet formulas", () => {
  const csv = expenseCSV([expense({ label: '=SUM(5,2)', note: 'A "quote",\nsecond line', category: " +test" })], "INR")
  assert.match(csv, /"2026-01-01"/)
  assert.ok(csv.includes("\"'=SUM(5,2)\""))
  assert.ok(csv.includes("\"' +test\""))
  assert.ok(csv.includes('"A ""quote"",\nsecond line"'))
  assert.ok(csv.includes('"55.00","INR"'))
})

test("queries include results after the first page and propagate partial failures", async () => {
  const items = Array.from({ length: 1205 }, (_, index) => index)
  assert.deepEqual(await allPages(async (from, to) => items.slice(from, to + 1)), items)
  await assert.rejects(allPages(async from => {
    if (from === 500) throw new Error("network")
    return items.slice(0, 500)
  }), /network/)
})

test("a new ledger has no purchases, goals or budget", () => {
  const fixture = ledgerSchema.parse(generatedLedger(localDay("2026-03-01")))
  assert.ok(fixture.expenses.length > 0)
  assert.deepEqual(emptyLedger(), { expenses: [], goals: [], budget: null, settings: { name: "", currency: "INR" } })
})

test("a failed account save is never silently retried or applied locally", async t => {
  const ledger = emptyLedger()
  const data = { mode: "account" as const, userId: randomUUID(), data: ledger }
  const change = changeSchema.parse({ type: "addExpenses", total: null, expenses: [expense()] })
  const send = t.mock.method(globalThis, "fetch", async () => Response.json({ error: "Offline" }, { status: 503 }))
  await assert.rejects(storeChange(data, change), /Offline/)
  assert.equal(send.mock.callCount(), 1)
  assert.equal(ledger.expenses.length, 0)
  send.mock.mockImplementation(async () => Response.json({ ok: true }))
  assert.equal((await storeChange(data, change)).expenses.length, 1)
  assert.equal(send.mock.callCount(), 2)
})
