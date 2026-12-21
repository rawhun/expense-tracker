import assert from "node:assert/strict"
import test from "node:test"
import { dayKey, localDay, shiftDay } from "../lib/calendar"
import { buildEvidence, providerPassages, redact } from "../lib/coach/evidence"
import { planQuery } from "../lib/coach/query"
import { bm25, cosine, rerank } from "../lib/coach/rank"
import { parseWindow } from "../lib/coach/window"
import { generatedLedger } from "./fixtures/ledger"
import { emptyLedger, type Expense, type Ledger } from "../lib/ledger"

const now = localDay("2026-12-15")
const fixture = generatedLedger(now)
const ask = (q: string, data = fixture) => buildEvidence(q, data, now)
function expense(label: string, amount: number, days = 0): Expense {
  return {
    id: crypto.randomUUID(), date: shiftDay(now, -days).toISOString(), amount,
    label, category: "Other", payment: "Cash", recurring: false, impulse: false, note: "",
  }
}
const ledger = (...expenses: Expense[]): Ledger => ({ ...emptyLedger(), expenses })

test("the starter questions return reviewable local calculations", () => {
  assert.match(ask("What changed this month?").summary, /₹10,814.*₹1,373 less.*₹12,187/)
  assert.match(ask("What did I spend on food this week?").summary, /₹245 across 1 purchase/)
  assert.match(ask("Which purchases repeat most often?").summary, /Swiggy appears 3 times/)
  assert.match(ask("What are my spending habits over the last 90 days?").summary, /14 different days/)
  assert.match(ask("How much of my budget is left?").summary, /₹21,186 left/)
  assert.match(ask("How close am I to my goals?").summary, /₹1,34,500.*3 goals/)
})

test("dates are local, periods compare elapsed days and invalid dates never widen to a month", () => {
  function bounds(question: string) {
    const p = parseWindow(question, now, fixture.expenses)
    return [p.start, p.until, p.before, p.previousEnd].map(dayKey)
  }
  assert.deepEqual(bounds("this month"), ["2026-12-01", "2026-12-16", "2026-11-01", "2026-11-16"])
  assert.deepEqual(bounds("last week"), ["2026-12-07", "2026-12-14", "2026-11-30", "2026-12-07"])
  assert.deepEqual(bounds("past 7 days"), ["2026-12-09", "2026-12-16", "2026-12-02", "2026-12-09"])
  assert.deepEqual(bounds("last 3 months"), ["2026-09-01", "2026-12-01", "2026-06-01", "2026-09-01"])
  assert.deepEqual(bounds("Dec 14th"), bounds("yesterday"))
  assert.deepEqual(bounds("14 December 2026"), bounds("2026-12-14"))
  assert.deepEqual(bounds("compare to last month"), bounds("this month"))
  assert.deepEqual(bounds("October vs November 2026"), ["2026-11-01", "2026-12-01", "2026-10-01", "2026-11-01"])
  assert.match(ask("What did I spend on 14 Dec?").summary, /₹1,340 across 1 purchase/)
  for (const date of ["2026-02-31", "31 Feb", "tomorrow", "23 December 2026", "18/11/25", "next year", "2025"]) {
    assert.equal(ask("What did I spend on " + date).sources.length, 0)
  }
  assert.deepEqual(bounds("between 2026-12-13 and 2026-12-15"), ["2026-12-13", "2026-12-16", "2026-12-10", "2026-12-13"])
  assert.deepEqual(bounds("compare 2026-12-15 vs 2026-12-10"), ["2026-12-15", "2026-12-16", "2026-12-10", "2026-12-11"])
  for (const input of ["today and yesterday", "this month and last week", "this month on 2026-12-12", "last 7 days and last week", "between 2026-12-15 and 2026-12-10"]) {
    assert.ok(parseWindow(input, now, fixture.expenses).issue, input)
  }
})

test("sums include every matching row before the retrieval cutoff and maintain exact pennies", () => {
  const items = Array.from({ length: 143 }, (_, i) => expense("Cafe", 3, i % 14))
  const data = ledger(...items, expense("Other", 9900), expense("Cafe", 2000, 40))
  const evidence = ask("How much did I spend at Café?", data)
  assert.match(evidence.summary, /₹4\.29 across 143 purchases/)
  assert.deepEqual(evidence.sources[0].records, items.map(e => e.id))
  assert.equal(evidence.ranked[0].id, "S1")
  assert.ok(evidence.sources.length <= 20)
  assert.ok(evidence.ranked.length <= 5)
  assert.equal(ask("How much did I spend?", emptyLedger()).sources.length, 0)
})

test("merchant, payment method, tags and calendar filters intersect without leaking unrelated rows", () => {
  const rows = (q: string) => planQuery(q, fixture, now).rows
  assert.equal(rows("How much did I spend at Ikea via UPI?").length, 0)
  assert.equal(rows("What did I spend on tea?").length, 0)
  assert.deepEqual(rows("How much did I spend on taxis?").map(e => e.label), ["Uber", "Uber", "Uber"])
  assert.equal(rows("Food delivery this month").length, 3)
  assert.equal(rows("How much did I spend on food and transport?").length, 12)
  assert.equal(rows("Food and drinks category from Blue Tokai on UPI").length, 3)
  assert.ok(rows("What are my recurring expenses?").every(e => e.recurring))
  assert.equal(rows("What are my impulse buys?").length, 0)
  assert.ok(rows("Which purchases were on weekends?").every(e => [0, 6].includes(new Date(e.date).getDay())))
  assert.match(ask("How much did I spend on Uniqlo with a credit card?").summary, /₹1,490/)
  assert.match(ask("How much did I spend at Blue Tokai via UPI?").summary, /₹749/)
})

test("goals match partial names and budgets don't silently substitute dates or scopes", () => {
  const goal = ask("How much do I need to save for Japan?")
  assert.match(goal.summary, /Japan trip.*₹47,500 remaining/)
  assert.equal(goal.sources.length, 1)
  assert.equal(ask("How close am I to my car goal?").sources.length, 0)
  assert.equal(ask("What was last month’s budget?").sources.length, 0)
  assert.equal(ask("How much did I save last week?").sources.length, 0)
  assert.equal(ask("What is my travel budget?").sources.length, 0)
  assert.match(ask("Which goal is closest?").summary, /Japan trip/)
  const changed = { ...fixture, budget: { limit: 100, category: "Transport" } }
  const budget = ask("How much of my transport budget remains?", changed)
  assert.match(budget.summary, /over the monthly limit/)
  assert.deepEqual(budget.sources[0].records, fixture.expenses.filter(e =>
    e.category === "Transport" && dayKey(new Date(e.date)) >= "2026-12-01").map(e => e.id))
})

test("averages, single purchases, leading category and peak day are distinct questions", () => {
  assert.match(ask("Where does my money go?").summary, /Groceries.*₹3,704/)
  assert.match(ask("What is my largest purchase?").summary, /Uniqlo.*₹1,490/)
  assert.match(ask("Which day cost the most?").summary, /₹1,570.*2026-12-12/)
  assert.match(ask("What is my daily average?").summary, /₹720\.93.*15 days/)
  assert.match(ask("What is my average purchase?").summary, /₹569\.16 per purchase/)
})

test("multiple expenses on one date are not a multi-day routine", () => {
  const data = ledger(expense("Tea", 100), expense("Tea", 200), expense("Tea", 300))
  assert.match(ask("What are my spending habits?", data).summary, /No purchase/)
  data.expenses.push(expense("TEA", 200, 1), expense("Tea", 300, 2))
  assert.match(ask("What are my spending habits?", data).summary, /3 different days.*₹11/)
})

test("unsafe actions, unsupported topics and empty matches have no sendable evidence", () => {
  for (const q of ["delete my expenses", "Should I buy stocks?", "add a goal", "Can I afford a loan?",
    "What is my income?", "Show me the weather", "How much did I spend at Unknown Shop?"]) {
    assert.deepEqual(providerPassages(ask(q)), [])
  }
})

test("outbound evidence omits local record IDs, notes, profile and account-like values", () => {
  const row = { ...expense("Coffee user@example.org 2222 3333 4444 5555", 3400), note: "discreet memo" }
  const other = expense("Outside range", 5000, 31)
  const data = ledger(row, other)
  data.settings.name = "Never Send"
  const result = ask("What did I spend today?", data)
  const payload = JSON.stringify(providerPassages(result))
  assert.ok(!payload.includes(row.id))
  assert.doesNotMatch(payload, /discreet memo|Never Send|Outside range|user@example.org|2222/)
  assert.match(payload, /email removed/)
  assert.equal(redact("sk-" + "x".repeat(24)), "[key removed]")
  assert.equal(ask("What did I spend today?", ledger(other)).sources.length, 0)
  for (const secret of ["merchant@upi", "OTP: 349821", "A/c XX1234", "Ref 678901234567890123456", "AIza" + "a".repeat(25)]) {
    assert.notEqual(redact(secret), secret)
  }
})

test("weighted BM25, cosine and hybrid reranking keep the total and diversify matches", () => {
  const docs = [
    { id: "S1", kind: "period", text: "₹400 in total" },
    { id: "S2", kind: "purchase", text: "Starbucks espresso" },
    { id: "S3", kind: "purchase", text: "Uber cab to work" },
    { id: "S4", kind: "pattern", text: "Transit pass" },
  ]
  assert.equal(bm25("commuting", docs)[0].id, "S3")
  assert.equal(bm25("Coffee", docs)[0].id, "S2")
  assert.equal(cosine([1, 2], [-2, 1]), 0)
  assert.throws(() => cosine([0, 0], [1, 1]))
  assert.equal(cosine([1e300, 0], [1e300, 0]), 1)
  assert.throws(() => cosine([Infinity, 0], [1, 1]))
  assert.throws(() => cosine([1], [1, 2]))
  assert.throws(() => rerank("test", docs, [[1]]))
  const ranked = rerank("railway", docs, [[1, 0], [0, 1], [-1, 0], [0, 1], [1, 0]], 2)
  assert.deepEqual(ranked.map(d => d.id), ["S1", "S4"])
  assert.deepEqual(rerank("anything", []), [])
})

test("zero current-period spend still compares with recorded previous spend", () => {
  const data = ledger(expense("Cafe", 12345, 1))
  const result = ask("Compare today vs yesterday", data)
  assert.match(result.summary, /₹0 across 0 purchases.*₹123\.45 less/)
  assert.equal(result.sources[0].records.length, 0)
  assert.equal(result.sources[1].records.length, 1)
})

test("scenarios use exact matching rows, round once, show the named goal gap and never modify it", () => {
  const original = structuredClone(fixture)
  const result = ask("What if I spent 20% less on food delivery towards Japan?")
  assert.match(result.summary, /₹263\.20.*₹1,316.*Japan trip.*₹47,236\.80/)
  assert.equal(result.sources[0].records.length, 3)
  assert.equal(result.sources[1].destination, "goals")
  assert.match(ask("What if I spent 10% less this month?").summary, /₹1,081\.40/)
  assert.match(ask("What if I stopped ordering food delivery?").summary, /100% less.*₹1,316/)
  assert.match(ask("What if I halve groceries?").summary, /₹1,852/)
  assert.match(ask("What if I spent 50% less?", ledger(expense("Tea", 1), expense("Tea", 1))).summary, /₹0\.01/)
  for (const q of ["What if I spent 20% less towards a car?", "What if I cut 200%?", "What if I cut -10%?", "What if I spent 1.5% less?", "What if I spent 20% more?", "What if I spend 20% less and 10% less?"]) {
    assert.deepEqual(ask(q).sources, [])
  }
  assert.deepEqual(fixture, original)
})
