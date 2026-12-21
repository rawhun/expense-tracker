import { z } from "zod"
import { cents, currencies, maxAmount, type Currency } from "./ledger"

// Conservative local extraction. Only these fields can cross the native/browser
// boundary. Raw text, bank references and account identifiers never belong here.
export const methods = ["UPI", "Credit card", "Debit card", "Card", "Bank transfer", "Wallet", ""] as const
export type Payment = {
  id: string
  amount: number
  currency: Currency
  merchant: string
  method: typeof methods[number]
  date?: string
}
type Result = { payment: Payment; error?: never } | { error: string; payment?: never }

const secrets = /\b(?:o[\s.-]*t[\s.-]*p|one[-\s]?time|pass(?:word|code)|verification|verify|security code|cvv|cvc|pin|login|log in|authenticate|authorization code|do not share)\b/i
const blocked = /\b(?:credited|received|incoming|refund(?:ed)?|revers(?:ed|al)|failed|declined|unsuccessful|pending|denied|rejected|cancelled|canceled|disputed|collect|request(?:s|ed)?|reminder|due|scheduled|upcoming|insufficient|will be|to be|attempt(?:ed)?|cashback|reward|mandate|reverted|could not|processing|approved for|authori[sz]ed|payable|pre[- ]?approved|withdraw(?:n|al))\b|\b(?:not|never|no)\s+(?:[\p{L}]+\s+){0,3}(?:paid|debited|spent|charged|sent|transferred|successful|successfully|completed|processed|payment)\b/iu
const outgoing = /\b(?:paid|spent|debited|sent|transferred|purchased|payment (?:of|successful|made|completed)|purchase (?:of|at)|charged)\b/i
const balances = /\b(?:avl(?:bl)?|avail(?:able)?|closing|remaining|current|total|ledger|a\/c)?\s*(?:bal(?:ance)?|limit)\b/i
const codes = /(₹|\b(?:INR|Rs\.?|rupees?)|\$|\bUSD|€|\bEUR|£|\bGBP)\s*:?\s*([0-9]+(?:,[0-9]+)*(?:\.[0-9]+)?)(?![0-9]|[.,][0-9]|[a-z])/gi
const unsupportedCurrencies = /[¥₩₽₺₫฿₱₪₴₦₿]|\b(?:CAD|AUD|NZD|SGD|HKD|JPY|CNY|CHF|AED|SAR|QAR|BDT|NPR|PKR|LKR|MYR|IDR|THB|RUB|KRW|BRL|MXN|ZAR)\s*(?:[$€£₹]|\d)/i
const privateWords = /\b(?:bank|account|acct|acc|a\/c|a[\/ ]?c|card|debit|credit|transaction|txn|ref\w*|uti|utr|upi|imps|neft|rtgs|vpa|ifsc|number|mobile|xx\w*|ending|code|help|call|support|balance|bal|rs|inr|usd|eur|gbp|your|you|has|been|payment|successful|today|tomorrow|for|from|by|to|on|at|via|using|with)\b/i

export function looksLikeAlert(text: string) {
  return secrets.test(text) || /\b(?:debited|credited|a\/c|avl|utr|txn|vpa|upi ref|ref(?:erence)?\s*(?:no|id|#|:)|card ending)\b/i.test(text)
    || (outgoing.test(text) && /\b(?:balance|bal|account|ref|failed|pending|received|refund|declined)\b/i.test(text))
}

function safeMerchant(value: string) {
  return value.length <= 54 && /^[\p{L}][\p{L}\p{M} &’'-]*$/u.test(value) &&
    value.split(" ").length <= 6 && !privateWords.test(value) && !blocked.test(value) && !secrets.test(value) && !outgoing.test(value)
}

function merchantHint(text: string) {
  const matches = [...text.matchAll(/\b(?:to|at|merchant|towards)\s*[:=-]?\s+([^,;|!()\n]+)/ig)]
  for (const match of matches) {
    const value = match[1].split(/\s+(?:on|via|using|with|through|by|from|for|ref\w*|txn|utr|upi|avl\w*|bal\w*|a\/c|acct|card|at|if|not|date|time|id|available)\b|\.(?:\s|$)/i)[0].trim()
    if (safeMerchant(value)) return value
  }
  return ""
}

function dateHint(text: string, unit: Currency) {
  const dates = new Set([
    ...[...text.matchAll(/\b20\d\d-\d\d-\d\d\b/g)].map(match => match[0]),
    ...(unit === "INR" ? [...text.matchAll(/\b(\d{1,2})[/-](\d{1,2})[/-](20\d\d)\b/g)].map(match =>
      [match[3], match[2].padStart(2, "0"), match[1].padStart(2, "0")].join("-")) : []),
  ])
  return dates.size === 1 ? z.iso.date().safeParse([...dates][0]).data : undefined
}

export function parsePayment(raw: string): Result {
  if (!raw.trim() || raw.length > 2000) return { error: "Paste one short, completed payment alert." }
  const text = raw.normalize("NFKC").replace(/\s+/g, " ").trim()
  if (text.length > 2000 || /[\p{Cc}\p{Cf}]/u.test(text)) return { error: "This alert contains unsupported text." }
  if (secrets.test(text)) return { error: "Security message skipped. Never paste passwords or verification codes." }
  if (blocked.test(text)) return { error: "Only completed outgoing payments can be added. This message was skipped." }
  const balance = balances.exec(text)
  const transaction = balance ? text.slice(0, balance.index) : text
  if (unsupportedCurrencies.test(transaction)) return { error: "The payment currency is unsupported or ambiguous. Enter the charged amount manually." }
  const matches = [...transaction.matchAll(codes)]
  const amount = matches.length === 1 && cents(matches[0][2])
  const signed = matches.some(match =>
    /[+\-−(]\s*$/.test(transaction.slice(0, match.index)) ||
    /^\s*(?:[-+−)]|(?:CR|DR)\b|[.,][0-9]|[eE][+\-]?\d)/i.test(transaction.slice(match.index + match[0].length)))
  const balanceAmounts = balance ? [...text.slice(balance.index).matchAll(codes)] : []
  if (!amount || signed || balanceAmounts.length > 1 || !outgoing.test(transaction) || [...text.matchAll(new RegExp(outgoing, "ig"))].length > 1) {
    return { error: "Couldn’t identify one completed payment. Check the text or add it manually." }
  }
  const mark = matches[0][1].toUpperCase()
  const currency = ["USD", "$"].includes(mark) ? "USD" : ["EUR", "€"].includes(mark) ? "EUR" :
    ["GBP", "£"].includes(mark) ? "GBP" : "INR"
  const method = /\b(?:upi|gpay|phonepe)\b/i.test(text) ? "UPI" :
    /\bcredit card\b/i.test(text) ? "Credit card" : /\bdebit card\b/i.test(text) ? "Debit card" :
    /\bcard\b/i.test(text) ? "Card" : /\b(?:imps|neft|rtgs|bank transfer)\b/i.test(text) ? "Bank transfer" :
    /\bwallet\b/i.test(text) ? "Wallet" : ""
  return { payment: {
    id: crypto.randomUUID(), amount, currency, method,
    merchant: merchantHint(transaction), date: dateHint(transaction, currency),
  } }
}

const handoff = z.strictObject({
  v: z.literal("1"),
  id: z.uuid().transform(id => id.toLowerCase()),
  amount: z.string().regex(/^[1-9]\d{0,11}$/).transform(Number).pipe(z.number().max(maxAmount)),
  currency: z.enum(currencies),
  method: z.enum(methods).default(""),
  merchant: z.string().trim().refine(value => !value || safeMerchant(value)).default(""),
  date: z.iso.date().optional(),
})

// Fragments are never trusted; parsing a link can only open an editable form.
export function paymentFromFragment(fragment: string): Result {
  const failure = { error: "This draft link is invalid. Try sharing the payment again." }
  if (!fragment.startsWith("#") || fragment.length > 600) return failure
  const params = new URLSearchParams(fragment.slice(1))
  if (new Set(params.keys()).size !== params.size) return failure
  const parsed = handoff.safeParse(Object.fromEntries(params))
  if (!parsed.success) return failure
  const { id, amount, currency, method, merchant, date } = parsed.data
  return { payment: { id, amount, currency, method, merchant, date } }
}
