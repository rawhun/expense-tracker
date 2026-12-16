import { test } from "node:test"
import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { dayKey, localDay, daysApart, periodBounds, shiftDay, shiftMonth } from "../lib/calendar"
import { budgetProgress, dailyTotals, goalProgress, grouped, report } from "../lib/reports"
import { type Expense } from "../lib/ledger"

function row(day: string, amount = 100, category = "Transport", hour = 12): Expense {
  const date = localDay(day)
  date.setHours(hour)
  return {
    id: randomUUID(), date: date.toISOString(), amount, category,
    label: "Metro", note: "", payment: "", impulse: false, recurring: false,
  }
}

test("midnight, end of day and future records respect device-local dates", () => {
  const today = localDay("2026-04-01")
  const rows = [row("2026-04-01", 101, "Coffee", 0), row("2026-04-01", 550, "Transport", 23),
    row("2026-03-31", 121, "Coffee", 23), row("2026-04-02", 400)]
  const r = report(rows, "day", today, today)
  assert.equal(r.total, 651)
  assert.equal(r.prior, 121)
  assert.equal(r.biggest?.amount, 550)
  assert.equal(r.payments[0].name, "Unspecified")
  assert.equal(report(rows, "month", today, today).total, 651)
})

test("week starts Monday and compares Monday through the same weekday", () => {
  const today = localDay("2026-12-15")
  const rows = ["2026-12-06","2026-12-07","2026-12-08","2026-12-09","2026-12-13","2026-12-14","2026-12-15","2026-12-16"].map(d => row(d))
  const r = report(rows, "week", today, today)
  assert.equal(dayKey(r.start), "2026-12-14")
  assert.equal(dayKey(r.until), "2026-12-16")
  assert.equal(dayKey(r.previousEnd), "2026-12-09")
  assert.equal(r.total, 200)
  assert.equal(r.prior, 200)
  assert.equal(dayKey(periodBounds(localDay("2026-12-13"), "week").start), "2026-12-07")
})

test("monthly comparison excludes nonmatching dates, including 31st and leap day", () => {
  const march = localDay("2024-03-31")
  const rows = [row("2024-01-31"), row("2024-02-01"), row("2024-02-29"), row("2024-03-01"), row("2024-03-31")]
  const month = report(rows, "month", march, march)
  assert.equal(month.total, 200)
  assert.equal(month.prior, 200)
  assert.equal(month.elapsed, 31)
  assert.equal(dayKey(month.previousEnd), "2024-03-01")
  const february = report(rows, "month", shiftMonth(march, -1), march)
  assert.equal(february.length, 29)
  assert.equal(february.prior, 100)
  assert.equal(dayKey(shiftMonth(march, -1)), "2024-02-01")
  const mid = report(rows, "month", march, localDay("2024-03-12"))
  assert.equal(mid.prior, 100)
  assert.equal(mid.total, 100)
})

test("DST transitions count calendar days, not elapsed hours", () => {
  const near = localDay("2026-03-07")
  assert.equal(daysApart(near, shiftDay(near, 2)), 2)
  const end = localDay("2026-11-02")
  assert.equal(daysApart(shiftDay(end, -3), end), 3)
  assert.equal(dayKey(shiftDay(localDay("2026-01-01"), -1)), "2025-12-31")
})

test("daily totals keep empty days and end at the exact ledger balance", () => {
  const start = localDay("2026-12-01")
  const points = dailyTotals([row("2026-12-01", 100), row("2026-12-03", 20), row("2026-12-03", 33)], start, 4)
  assert.deepEqual(points.map(p => p.amount), [100, 0, 53, 0])
  assert.deepEqual(points.map(p => p.cumulative), [100, 100, 153, 153])
})

test("categories combine case variants and totals do not depend on row order", () => {
  const rows = [row("2026-01-01", 512), row("2026-01-02", 15, "transport"), row("2026-01-02", 500, "Food")]
  assert.deepEqual(grouped(rows, "category"), [
    { name: "Transport", amount: 527, count: 2 }, { name: "Food", amount: 500, count: 1 },
  ])
  assert.equal(grouped(rows, "label")[0].count, 3)
})

test("budget includes today, respects category, clamps negative daily allowance and rolls over", () => {
  const now = localDay("2026-04-28")
  const expenses = [row("2026-04-02", 320), row("2026-04-27", 810, "Food"), row("2026-03-29", 610)]
  const specific = budgetProgress({ limit: 1000, category: "transport" }, expenses, now, now)
  assert.equal(specific.daysLeft, 3)
  assert.equal(specific.spent, 320)
  assert.equal(specific.balance, 680)
  assert.equal(specific.perDay, 226)
  const all = budgetProgress({ limit: 1000, category: null }, expenses, now, now)
  assert.equal(all.balance, -130)
  assert.equal(all.percent, 100)
  assert.equal(all.perDay, 0)
  const next = localDay("2026-05-01")
  assert.equal(budgetProgress({ limit: 1000, category: null }, expenses, next, next).balance, 1000)
  assert.equal(budgetProgress({ limit: 1000, category: null }, expenses, now, next).perDay, null)
})

test("goals show an exact gap and never round to completion early", () => {
  const now = localDay("2026-03-17")
  const goal = { title: "Trip", id: randomUUID(), target: 10000, saved: 9999, deadline: "2026-04-01" }
  assert.deepEqual(goalProgress(goal, now), { remaining: 1, percent: 99, days: 15, weeks: 3, perWeek: 1 })
  assert.equal(goalProgress({ ...goal, saved: 10001 }, now).percent, 100)
  assert.equal(goalProgress({ ...goal, saved: 10001 }, now).remaining, 0)
  assert.equal(goalProgress({ ...goal, deadline: null }, now).perWeek, null)
  assert.equal(goalProgress({ ...goal, deadline: "2026-03-16" }, now).perWeek, null)
  assert.equal(goalProgress({ ...goal, saved: 0 }, now).perWeek, 3334)
})
