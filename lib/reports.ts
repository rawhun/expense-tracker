import { dayKey, daysApart, daysInMonth, localDay, periodBounds, shiftDay, adjacentPeriod, type Period } from "./calendar"
import { sum, type Budget, type Expense, type Goal } from "./ledger"

export function inRange(expenses: Expense[], start: Date, end: Date) {
  const from = dayKey(start), until = dayKey(end)
  return expenses.filter(e => {
    const key = dayKey(new Date(e.date))
    return key >= from && key < until
  })
}

export function grouped(expenses: Expense[], field: "category" | "label" | "payment") {
  const groups = new Map<string, { name: string; amount: number; count: number }>()
  for (const e of expenses) {
    const name = e[field] || "Unspecified"
    const key = name.toLowerCase()
    const group = groups.get(key) || { name, amount: 0, count: 0 }
    group.amount += e.amount
    group.count++
    groups.set(key, group)
  }
  return [...groups.values()].sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name))
}

export function report(expenses: Expense[], period: Period, anchor: Date, today: Date) {
  const { start, end } = periodBounds(anchor, period)
  const previousStart = adjacentPeriod(start, period, -1)
  const current = dayKey(today) >= dayKey(start) && dayKey(today) < dayKey(end)
  const until = current ? shiftDay(today, 1) : end
  const elapsed = daysApart(start, until)
  const previousDays = daysApart(previousStart, start)
  // Compare this month through the same numbered day in the previous month.
  const previousEnd = current ? shiftDay(previousStart, Math.min(previousDays, elapsed)) : start
  const rows = inRange(expenses, start, until)
  const previous = inRange(expenses, previousStart, previousEnd)
  const total = sum(rows), prior = sum(previous)
  const biggest = rows.reduce<Expense | null>((best, row) =>
    !best || row.amount > best.amount ? row : best, null)
  const categories = grouped(rows, "category")
  const payments = grouped(rows, "payment")
  const repeats = grouped(rows, "label").filter(m => m.count > 1)
  return {
    rows, total, prior, previous, biggest, categories, payments, repeats,
    current, start, end, until, previousStart, previousEnd, elapsed,
    length: daysApart(start, end),
  }
}

export type Report = ReturnType<typeof report>

export function categoryChanges(rows: Expense[], prior: Expense[]) {
  const values = new Map<string, { name: string; amount: number; prior: number }>()
  for (const g of grouped(prior, "category")) {
    values.set(g.name.toLowerCase(), { name: g.name, amount: 0, prior: g.amount })
  }
  for (const g of grouped(rows, "category")) {
    const key = g.name.toLowerCase()
    values.set(key, { name: g.name, amount: g.amount, prior: values.get(key)?.prior ?? 0 })
  }
  return [...values.values()].filter(c => c.amount !== c.prior)
    .sort((a, b) => Math.abs(b.amount - b.prior) - Math.abs(a.amount - a.prior))
}

export function dailyTotals(rows: Expense[], start: Date, length: number) {
  const amounts = new Map<string, number>()
  for (const row of rows) {
    const day = dayKey(new Date(row.date))
    amounts.set(day, (amounts.get(day) || 0) + row.amount)
  }
  let cumulative = 0
  return Array.from({ length }, (_, i) => {
    const date = shiftDay(start, i)
    const amount = amounts.get(dayKey(date)) ?? 0
    cumulative += amount
    return { date, amount, cumulative }
  })
}

export function budgetProgress(budget: Budget, expenses: Expense[], anchor: Date, today: Date) {
  const month = report(expenses, "month", anchor, today)
  const spent = sum(month.rows.filter(row => !budget.category ||
    row.category.toLowerCase() === budget.category.toLowerCase()))
  const balance = budget.limit - spent
  const days = daysInMonth(anchor)
  const daysLeft = month.current ? days - today.getDate() + 1 : 0
  const pace = Math.round(budget.limit * month.elapsed / days)
  return {
    spent, balance, daysLeft, pace,
    perDay: daysLeft ? Math.floor(Math.max(0, balance) / daysLeft) : null,
    percent: Math.min(100, spent / budget.limit * 100),
  }
}

export function goalProgress(goal: Goal, now: Date) {
  const remaining = Math.max(0, goal.target - goal.saved)
  const days = goal.deadline ? daysApart(now, localDay(goal.deadline)) : null
  const weeks = days !== null && days >= 0 ? Math.max(1, Math.ceil(days / 7)) : null
  return {
    remaining, days, weeks,
    perWeek: weeks ? Math.ceil(remaining / weeks) : null,
    percent: goal.target > 0 ? Math.min(100, Math.floor(100 * goal.saved / goal.target)) : 0,
  }
}
