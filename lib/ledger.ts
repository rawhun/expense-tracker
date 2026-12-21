import { z } from "zod"

export const currencies = ["INR", "USD", "EUR", "GBP"] as const
export type Currency = (typeof currencies)[number]

const locale = { INR: "en-IN", USD: "en-US", EUR: "en-IE", GBP: "en-GB" }
const formats = new Map<string, Intl.NumberFormat>()

// All in-memory amounts are integer hundredths. Postgres stores decimal(12,2).
export const maxAmount = 999_999_999_999
export function cents(value: string): number | null {
  const text = value.trim()
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})*,\d{3})(?:\.\d{1,2})?$/.test(text)) return null
  const [units, fraction = ""] = text.replaceAll(",", "").split(".")
  const amount = Number(units) * 100 + Number(fraction.padEnd(2, "0"))
  return amount <= maxAmount ? amount : null
}

export function decimal(amount: number) {
  return (amount / 100).toFixed(2)
}

export function money(amount: number, currency: Currency) {
  const key = currency + (amount % 100 ? "fraction" : "whole")
  if (!formats.has(key)) {
    formats.set(key, new Intl.NumberFormat(locale[currency], {
      currency, style: "currency", minimumFractionDigits: amount % 100 ? 2 : 0, maximumFractionDigits: 2,
    }))
  }
  return formats.get(key)!.format(amount / 100)
}

export const categories = [
  "Food & Drinks", "Groceries", "Transport", "Shopping", "Housing", "Utilities",
  "Entertainment", "Health", "Education", "Travel", "Other",
]
export const paymentMethods = ["UPI", "Cash", "Credit card", "Debit card", "Bank transfer", "Wallet"]

const positive = z.number().int().min(1).max(maxAmount)
const saved = z.number().int().min(0).max(maxAmount)
const category = z.string().trim().min(1).max(80)
export const budgetSchema = z.object({ limit: positive, category: category.nullable() })
export const expenseSchema = z.object({
  id: z.uuid(),
  label: z.string().trim().min(1).max(160),
  amount: positive,
  category,
  date: z.iso.datetime({ offset: true }),
  payment: z.string().trim().max(80),
  note: z.string().trim().max(1000),
  recurring: z.boolean(),
  impulse: z.boolean(),
})
export const goalSchema = z.object({
  id: z.uuid(),
  title: z.string().trim().min(1).max(120),
  target: positive,
  saved,
  deadline: z.iso.date().nullable(),
})
export const settingsSchema = z.object({
  name: z.string().trim().max(80),
  currency: z.enum(currencies),
})
export const ledgerSchema = z.object({
  expenses: z.array(expenseSchema),
  goals: z.array(goalSchema),
  budget: budgetSchema.nullable(),
  settings: settingsSchema,
})
export type Expense = z.infer<typeof expenseSchema>
export type Goal = z.infer<typeof goalSchema>
export type Budget = z.infer<typeof budgetSchema>
export type Ledger = z.infer<typeof ledgerSchema>
export type Mode = "demo" | "local" | "account"

export function hasFinancialRecords(data: Pick<Ledger, "expenses" | "goals" | "budget">) {
  return data.expenses.length > 0 || data.goals.length > 0 || data.budget !== null
}

export const changeSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("addExpenses"),
    expenses: z.array(expenseSchema).min(1).max(20),
    total: positive.nullable(),
  }),
  z.object({ type: z.literal("editExpense"), expense: expenseSchema }),
  z.object({ type: z.literal("deleteExpense"), id: z.uuid() }),
  z.object({ type: z.literal("addGoal"), goal: goalSchema }),
  z.object({ type: z.literal("editGoal"), goal: goalSchema, previous: saved }),
  z.object({ type: z.literal("deleteGoal"), id: z.uuid() }),
  z.object({ type: z.literal("budget"), budget: budgetSchema.nullable() }),
  z.object({ type: z.literal("settings"), settings: settingsSchema }),
]).superRefine((change, ctx) => {
  if (change.type !== "addExpenses") return
  const { expenses, total } = change
  if (total !== null && sum(expenses) !== total) {
    ctx.addIssue({ code: "custom", message: "The amounts must add up to the total." })
  }
  if (new Set(expenses.map(e => e.id)).size !== expenses.length) {
    ctx.addIssue({ code: "custom", message: "Repeated item in a split." })
  }
})

export type Change = z.infer<typeof changeSchema>

export function emptyLedger(): Ledger {
  return { settings: { name: "", currency: "INR" }, budget: null, expenses: [], goals: [] }
}

export function sum(rows: readonly Expense[]) {
  return rows.reduce((total, row) => total + row.amount, 0)
}

export function byDate(rows: Expense[]) {
  return rows.slice().sort((a, b) => Date.parse(b.date) - Date.parse(a.date))
}

export function applyChange(data: Ledger, change: Change): Ledger {
  const { goals, expenses } = data
  const conflict = "This record changed. Reload to see the latest version."
  switch (change.type) {
    case "addExpenses":
      if (expenses.some(e => change.expenses.some(row => row.id === e.id))) throw new Error(conflict)
      return { ...data, expenses: byDate([...change.expenses, ...expenses]) }
    case "editExpense":
      if (!expenses.some(e => e.id === change.expense.id)) throw new Error(conflict)
      return { ...data, expenses: byDate(expenses.map(e => e.id === change.expense.id ? change.expense : e)) }
    case "deleteExpense":
      return { ...data, expenses: expenses.filter(e => e.id !== change.id) }
    case "addGoal":
      if (goals.some(g => g.id === change.goal.id)) throw new Error(conflict)
      return { ...data, goals: [change.goal, ...goals] }
    case "editGoal":
      if (!goals.some(g => g.id === change.goal.id && g.saved === change.previous)) throw new Error(conflict)
      return { ...data, goals: goals.map(g => g.id === change.goal.id ? change.goal : g) }
    case "deleteGoal":
      return { ...data, goals: goals.filter(g => g.id !== change.id) }
    case "budget":
      return { ...data, budget: change.budget }
    case "settings":
      if (data.settings.currency !== change.settings.currency && hasFinancialRecords(data)) {
        throw new Error("Currency is locked while your ledger contains expenses, goals or a budget.")
      }
      return { ...data, settings: change.settings }
  }
}
