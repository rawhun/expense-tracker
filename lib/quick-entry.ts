import { cents, decimal, type Currency, type Expense } from "./ledger"
import { dayKey, shiftDay } from "./calendar"

export type Line = { id: string; label: string; amount: string; category: string }
export type Draft = {
  lines: Line[]
  date: string
  payment: string
  note: string
  total: string
  recurring: boolean
  impulse: boolean
  hint?: string
}

const rules: [RegExp, string][] = [
  [/\b(grocer(y|ies)|vegetables|fruit|big\s?basket|blinkit|zepto|supermarket|milk|dmart|instamart)\b/i, "Groceries"],
  [/\b(uber|ola|metro|bus|auto|rapido|fuel|petrol|diesel|train|taxi|cab|parking|toll|rickshaw)\b/i, "Transport"],
  [/\b(lunch|dinner|snacks?|chips|chai|tea|coffee|breakfast|meal|restaurant|pizza|swiggy|zomato|delivery|cafe|café|bakery|food|starbucks)\b/i, "Food & Drinks"],
  [/\b(apartment|rent|maintenance|housing)\b/i, "Housing"],
  [/\b(netflix|movie|cinema|show|spotify|concert|games?)\b/i, "Entertainment"],
  [/\b(bills?|wifi|internet|broadband|electricity|water|recharge|airtel|jio|gas)\b/i, "Utilities"],
  [/\b(shopping|clothes|shirt|shoes|flipkart|myntra|amazon|bookstore)\b/i, "Shopping"],
  [/\b(health|doctor|pharmacy|dentist|medicine|hospital|gym)\b/i, "Health"],
  [/\b(college|school|tuition|course|education|books?)\b/i, "Education"],
  [/\b(flight|airfare|hotel|holiday|vacation|travel|airbnb)\b/i, "Travel"],
]

export function guessCategory(label: string, history: Expense[]) {
  const exact = history.find(e => e.label.toLowerCase() === label.trim().toLowerCase())
  return exact?.category ?? rules.find(([regex]) => regex.test(label))?.[1] ?? "Other"
}

const payments = [
  [/\b(?:upi|gpay|google pay|phonepe|paytm)\b/i, "UPI"],
  [/\bcash\b/i, "Cash"],
  [/\bcredit card\b/i, "Credit card"],
  [/\bdebit card\b/i, "Debit card"],
  [/\bcard\b/i, "Card"],
  [/\bbank transfer\b/i, "Bank transfer"],
] as const

const marks: Record<Currency, RegExp> = {
  INR: /₹|\b(?:inr|rs\.?|rupees?)(?=\s|\d|$)/i,
  USD: /\$|\b(?:usd|dollars?)(?=\s|\d|$)/i,
  EUR: /€|\b(?:eur|euros?)(?=\s|\d|$)/i,
  GBP: /£|\b(?:gbp|pounds?)(?=\s|\d|$)/i,
}

export function blankLine(): Line {
  return { id: crypto.randomUUID(), label: "", category: "Other", amount: "" }
}

function clean(text: string) {
  const label = text.replace(/\s+/g, " ").trim()
    .replace(/^(?:i\s+)?(?:(?:spent|paid|bought|log|add|on|for|at|to|in|from|a|an)\b[\s:,-]*)+/i, "")
    .replace(/\s+\b(?:on|for|at|via|using|with|by|in|cost|was|spent|paid)\b$/i, "")
    .trim().replace(/^[,\s:]+|[,.\s:]+$/g, "")
  return label.charAt(0).toUpperCase() + label.slice(1)
}

function extractLine(part: string, expenses: Expense[]) {
  const amounts = [...part.matchAll(/(?:^|\s)([+-]?(?:\d[\d,]*(?:\.\d+)?|\.\d+))(?=\s|$)/g)]
  const amount = amounts.length === 1 ? cents(amounts[0][1]) : null
  const label = clean(amounts.length === 1 ? part.replace(amounts[0][0], " ") : part)
  return { id: crypto.randomUUID(), amount: amount ? decimal(amount) : "", label, category: guessCategory(label, expenses) }
}

// A single amount for several things is a receipt total, never an estimated split.
export function quickDraft(raw: string, now: Date, currency: Currency, expenses: Expense[]): Draft {
  let input = raw.trim().replace(/[.!]$/, "")
  const yesterday = /\byesterday\b/i.test(input)
  const date = dayKey(yesterday ? shiftDay(now, -1) : now)
  input = input.replace(/\b(?:today|yesterday)\b/gi, " ")
  const method = payments.find(([pattern]) => pattern.test(input))
  if (method) input = input.replace(method[0], " ").replace(/\b(?:via|using|by|with|in)\s*$/i, "")
  const base = { date, payment: method?.[1] ?? "", recurring: false, impulse: false, note: "", total: "" }
  if (Object.entries(marks).some(([code, regex]) => code !== currency && regex.test(input))) {
    return { ...base, lines: [blankLine()], hint: "This uses another currency. Enter the amount in " + currency + "." }
  }
  input = input.replace(new RegExp(marks[currency], "gi"), " ").replace(/\s+/g, " ").trim()
  if (/(?:^|\s)[-−+]\s*\d|\b\d{1,4}[\/:-]\d{1,2}|(?:^|\s)\d+\.?\d*\.\d+\.\d+/.test(input)) {
    return { ...base, lines: [blankLine()], hint: "Check the amount and date before saving." }
  }
  const parts = input.split(/\s+(?:and|\+)\s+|,\s+|,(?!\d)|[;\n]/i).map(p => p.trim()).filter(Boolean)
  if (parts.length > 20) return { ...base, lines: [blankLine()], hint: "Add up to 20 items at a time." }
  const lines = parts.map(part => extractLine(part, expenses))
  if (!lines.length) return { ...base, lines: [blankLine()] }
  const priced = lines.filter(l => l.amount)
  if (lines.length > 1 && priced.length === 1 && lines.every(l => l.label)) {
    const total = priced[0].amount
    return { ...base, total, lines: lines.map(line => ({ ...line, amount: "" })), hint: "Enter the prices or keep one expense." }
  }
  if (lines.length > 1 && lines.every(l => !l.label || !l.amount) && priced.length === 1) {
    const label = lines.map(l => l.label).filter(Boolean).join(", ")
    return { ...base, lines: [{ ...priced[0], label, category: guessCategory(label, expenses) }] }
  }
  return { ...base, lines }
}

export function editDraft(e: Expense): Draft {
  return {
    lines: [{ id: e.id, label: e.label, amount: decimal(e.amount), category: e.category }],
    date: dayKey(new Date(e.date)), payment: e.payment, note: e.note, total: "",
    recurring: e.recurring, impulse: e.impulse,
  }
}
