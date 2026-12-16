import { cents, decimal, type Expense, type Goal } from "./ledger"
import { dayKey } from "./calendar"

export type ExpenseRecord = {
  id: string
  amount: number | string
  merchant: string | null
  category: string | null
  payment_method: string | null
  notes: string | null
  is_recurring: boolean | null
  is_impulse: boolean | null
  date: string
}

export type GoalRecord = {
  id: string
  title: string
  current_amount: number | string | null
  target_amount: number | string
  deadline: string | null
}

function readAmount(value: string | number) {
  const result = cents(String(value))
  if (result === null) throw new Error("Unexpected amount in database")
  return result
}

export function readExpense(row: ExpenseRecord): Expense {
  return {
    id: row.id,
    label: row.merchant?.trim() || row.category?.trim() || "Expense",
    amount: readAmount(row.amount),
    category: row.category?.trim() || "Other",
    date: new Date(row.date).toISOString(),
    payment: row.payment_method || "",
    note: row.notes || "",
    recurring: !!row.is_recurring,
    impulse: !!row.is_impulse,
  }
}

export function writeExpense(expense: Expense) {
  return {
    merchant: expense.label, amount: decimal(expense.amount), category: expense.category,
    payment_method: expense.payment || null, notes: expense.note || null, date: expense.date,
    is_recurring: expense.recurring, is_impulse: expense.impulse,
  }
}

export function readGoal(row: GoalRecord): Goal {
  return {
    id: row.id,
    title: row.title,
    saved: readAmount(row.current_amount ?? 0),
    target: readAmount(row.target_amount),
    deadline: row.deadline?.slice(0, 10) || null,
  }
}

export function writeGoal(goal: Goal) {
  return {
    title: goal.title,
    current_amount: decimal(goal.saved),
    target_amount: decimal(goal.target),
    deadline: goal.deadline ? goal.deadline + "T00:00:00.000Z" : null,
    status: goal.saved >= goal.target ? "completed" : "active",
  }
}

export async function allPages<T>(fetchRows: (from: number, to: number) => Promise<T[]>, size = 500) {
  const rows: T[] = []
  for (;;) {
    const page = await fetchRows(rows.length, rows.length + size - 1)
    rows.push(...page)
    if (page.length < size) return rows
  }
}

export function expenseCSV(rows: Expense[], currency: string) {
  const escape = (cell: string) => {
    const text = /^[\s\u0000-\u001f]*[=+\-@]/.test(cell) ? "'" + cell : cell
    return '"' + text.replaceAll('"', '""') + '"'
  }
  const columns = ["Local date", "Timestamp (UTC)", "Description", "Category", "Amount", "Currency", "Payment method", "Notes", "Recurring", "Unplanned"]
  return "\uFEFF" + [columns, ...rows.map(e => [
    dayKey(new Date(e.date)), e.date, e.label, e.category, decimal(e.amount), currency, e.payment, e.note,
    e.recurring ? "Yes" : "No", e.impulse ? "Yes" : "No",
  ])].map(r => r.map(escape).join(",")).join("\r\n")
}
