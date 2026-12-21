import { dayKey, displayDate, shiftDay, shiftMonth } from "../calendar"
import { monthOf, parseWindow, labelRange, type Window } from "./window"
import { normalize, tokens } from "./rank"
import { type Expense, type Ledger } from "../ledger"
import { inRange } from "../reports"

export type Topic = "spend" | "goals" | "budget" | "changes" | "repeats" | "largest" | "category" | "peak" | "average" | "habits" | "unknown"
export type Scope = {
  topic: Topic
  window: Window
  range: string
  filter: string
  rows: Expense[]
  previous: Expense[]
  selectedGoals: Ledger["goals"]
  message?: string
}

function phrase(question: string, value: string) {
  const pattern = normalize(value)
  return !!pattern && (" " + question + " ").includes(" " + pattern + " ")
}

const vocabulary = [
  { name: "Taxis", query: /\b(taxis?|cabs?|rideshare|rides?)\b/, pattern: /\b(taxis?|cabs?|rideshare|uber|ola|rapido|lyft|rides?)\b/ },
  { name: "Tea", query: /\b(tea|chai)\b/, pattern: /\b(tea|chai)\b/ },
  { name: "Coffee", query: /\b(coffees?|caffeine|cafes?|latte)\b/, pattern: /\b(coffees?|latte|espresso|tokai|cafe|starbucks|cappuccino)\b/ },
  { name: "Food delivery", query: /\b(delivery|deliveries|takeout|takeaway)\b/, pattern: /\b(delivery|takeout|swiggy|zomato|takeaway|ubereats)\b/ },
  { name: "Transport", query: /\b(transport|commute|commuting|transportation)\b/, pattern: /\b(transport|commute|metro|uber|ola|rapido|transportation|cabs?|taxis?|bus|train)\b/ },
  { name: "Food & Drinks", query: /\b(food|dining|meals?|restaurants?)\b/, pattern: /\b(food|dining|meals?|restaurants?|lunch|dinner|breakfast)\b/ },
  { name: "Groceries", query: /\b(grocery|groceries|supermarket)\b/, pattern: /\b(grocery|groceries|supermarket|bigbasket)\b/ },
  { name: "Shopping", query: /\b(shopping|clothing)\b/, pattern: /\b(shopping|clothing|apparel)\b/ },
  { name: "Smoking", query: /\b(smoking|tobacco|cigarettes?)\b/, pattern: /\b(smoking|tobacco|cigarettes?|cigs?)\b/ },
  { name: "Rent", query: /\brent\b/, pattern: /\brent\b/ },
]

const ignored = new Set(("spend spends spending spent cost costs purchases purchase payments payment transactions transaction expenses expense buys order orders ordering bought tagged marked tags tag " +
  "summary breakdown total paid money more less changes changed change compare vs versus difference against higher lower increase decrease " +
  "biggest largest highest priciest expensive top repeat repeated frequent frequently often most days day weeks weekly week " +
  "months monthly today yesterday past previous category categories go going gone went up down month did per than compared " +
  "look like been about between these those history records ever time during amount using method made much out mine " +
  "together give find tell highlight were by last year reduce save cut back could if help via " +
  "usually average daily review list across different items habits where every decreased increased " +
  "analyze explain fall rose rise repeats merchants merchant patterns habit s each towards many times paid " +
  "budget allowance limit left remaining remains right now left track under over pace so far still doing within " +
  "goals goal savings saving saved target targets progress need needed close reach until away complete completed soon closest nearest almost will need plan should contributing contribute contribution " +
  "weekday weekdays weekend weekends unplanned impulse unexpected subscriptions subscription recurring renewal renewals " +
  "tend tends lately regular normally typical common about show please sum just give only which amount day " +
  "how break down more less trend trends compare difference comparison since until through between").split(" "))

const weekDays = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"]
const weekdays = weekDays.flatMap(day => [day, day + "s"])

function filters(q: string, expenses: Expense[]) {
  const criteria: ((e: Expense) => boolean)[] = []
  const labels: string[] = []
  const consumed = new Set<string>()
  function add(name: string, match: (e: Expense) => boolean) {
    labels.push(name)
    normalize(name).split(" ").forEach(term => consumed.add(term))
    criteria.push(match)
  }
  const named = (field: "category" | "label" | "payment", extra: string[] = []) =>
    [...new Map([...expenses.map(e => e[field]), ...extra].map(name => [normalize(name), name])).values()]
      .filter(word => word.length >= 2 && phrase(q, word) && !ignored.has(normalize(word)))
      .sort((a, b) => b.length - a.length)
      .filter((word, i, all) => !all.slice(0, i).some(longer => phrase(normalize(longer), word)))
  const categories = named("category")
  const merchants = named("label")
  const methods = named("payment", ["UPI", "Cash", "Debit card", "Credit card", "Wallet", "Bank transfer"])
  const topics = vocabulary.filter(v => v.query.test(q) &&
    !(v.name === "Food & Drinks" && /\bfood delivery\b/.test(q)))
  const exact = merchants.filter(name => !topics.some(t => t.query.test(normalize(name))) ||
    /\b(at|from)\b/.test(q) || (name.includes(" ") && phrase(q, name)))
  const categoryMode = categories.length > 0 && (/\bcategory\b/.test(q) || !topics.length)
  const namedFilter = (field: "category" | "label" | "payment", values: string[]) => {
    if (!values.length) return
    const keys = new Set(values.map(normalize))
    add(values.join(" or "), row => keys.has(normalize(row[field])))
  }
  namedFilter("label", exact)
  if (categoryMode) namedFilter("category", categories)
  else if (topics.length) {
    for (const word of q.split(" ")) if (topics.some(t => t.query.test(word))) consumed.add(word)
    if (/\bfood delivery\b/.test(q)) consumed.add("food")
    add(topics.map(t => t.name).join(" or "), row =>
      topics.some(t => t.pattern.test(normalize(row.label + " " + row.category))))
  }
  namedFilter("payment", methods)
  if (/\b(recurring|subscriptions?|renewals?)\b/.test(q)) add("Recurring", row => row.recurring)
  if (/\b(unplanned|impulse|unexpected)\b/.test(q)) add("Unplanned", row => row.impulse)
  const weekends = /\bweekends?\b/.test(q), workdays = /\bweekdays?\b/.test(q)
  if (weekends !== workdays) add(weekends ? "Weekends" : "Weekdays",
    row => [0, 6].includes(new Date(row.date).getDay()) === weekends)
  const days = weekDays.flatMap((name, index) => phrase(q, name) || phrase(q, name + "s") ? [index] : [])
  if (days.length) add(days.map(d => displayDate(shiftDay(new Date(2023, 0, 1), d), { weekday: "long" })).join(" or "),
    row => days.includes(new Date(row.date).getDay()))
  const residual = tokens(q).filter(t => !ignored.has(t) && !consumed.has(t) && monthOf(t) < 0 &&
    !weekdays.includes(t) && !/^\d+(?:st|nd|rd|th)?$/.test(t))
  if (residual.length) {
    // Keep "Unknown Shop via UPI" scoped to Unknown Shop, even when the method exists.
    add(residual.join(" "), row => {
      const text = normalize(row.label + " " + row.category + " " + row.payment)
      return residual.every(term => phrase(text, term))
    })
  }
  const multi = [categories, exact, methods, topics, days].some(list => list.length > 1) || (weekends && workdays)
  return { label: labels.join(" · "), multi, matches: (row: Expense) => criteria.every(test => test(row)) }
}

export function planQuery(input: string, data: Ledger, today: Date): Scope {
  const q = normalize(input)
  const window = parseWindow(input, today, data.expenses)
  const range = window.issue ? "Choose a period" : labelRange(window.start, window.until)
  const filter = filters(q, data.expenses)
  const goalTerms = tokens(q).filter(t => !ignored.has(t) && monthOf(t) < 0 && !/^\d+$/.test(t))
  const exactGoals = data.goals.filter(g => phrase(q, g.title))
  const selectedGoals = exactGoals.length ? exactGoals : !goalTerms.length ? [] :
    data.goals.filter(g => goalTerms.every(t => phrase(normalize(g.title), t)))
  const topic: Topic = /\b(budget|allowance|limit)\b/.test(q) ? "budget" :
    /\b(goals?|saved|savings|target|fund|progress)\b/.test(q) || /\bdid i save\b/.test(q) ||
      (selectedGoals.length && (exactGoals.length || /\b(save|reach|close|need)\b/.test(q))) ? "goals" :
    /\b(compared?|changes?|changed|trends?|vs|versus|comparison|difference|higher|lower|more|less|increase|decrease)\b/.test(q) ? "changes" :
    /\b(repeat|repeated|frequent|often|most often|frequently|repeats)\b/.test(q) ? "repeats" :
    /\b(average|per (?:day|purchase|transaction|expense))\b/.test(q) ? "average" :
    /\b(habits?|patterns?|cut back|reduce|usually|tend|tends)\b/.test(q) ? "habits" :
    /\b(day|date|when)\b/.test(q) && /\b(most|highest|biggest|largest)\b/.test(q) ? "peak" :
    /\b(category|categories|breakdown|where|most)\b/.test(q) && !/\b(purchase|expense|transaction)\b/.test(q) ? "category" :
    /\b(biggest|largest|highest|priciest|expensive|top)\b/.test(q) ? "largest" :
    /\b(impulse|unplanned|recurring|subscriptions?|spend|spends|spending|spent|cost|costs|purchases?|payments?|transactions?|expenses?|summary|breakdown|total|paid|money|how much)\b/.test(q) ? "spend" : "unknown"

  const rows = inRange(data.expenses, window.start, window.until).filter(filter.matches)
  const previous = inRange(data.expenses, window.before, window.previousEnd).filter(filter.matches)
  const current = dayKey(window.start) === dayKey(shiftMonth(today, 0)) && dayKey(window.until) === dayKey(shiftDay(today, 1))
  let message: string | undefined
  if (/\b(invest|stocks?|loan|medical|diagnose|should i buy|afford|tax|credit score|income|salary|balance in my bank)\b/.test(q)) {
    message = "I can check recorded expenses and goals. I don’t have the information to assess that decision."
  } else if (/\b(log|add|create|delete|remove|update|edit)\b/.test(q) || /\btransfer\b/.test(q) && !/\bbank transfer\b/.test(q)) {
    message = "The coach is read-only. Use Add expense or Goals to change your records."
  } else if (window.issue) {
    message = window.issue
  } else if (topic === "budget" && !current) {
    message = "I only have the current monthly budget. Try asking how much of it is left."
  } else if (topic === "budget" && filter.label && data.budget &&
    normalize(filter.label) !== normalize(data.budget.category ?? "")) {
    message = "Your monthly limit covers " + (data.budget.category ?? "all spending") + ". Ask about the whole budget or a category’s spending."
  } else if (topic === "goals" && /\b(last|previous|yesterday|ago|past)\b/.test(q)) {
    message = "Only current savings balances are available. I don’t have a history of goal deposits."
  } else if (topic === "goals" && goalTerms.length && !selectedGoals.length && data.goals.length) {
    message = "No matching savings goal. Try a goal name or ask about all goals."
  } else if (topic === "changes" && filter.multi) {
    message = "Compare one category, merchant or payment method at a time. Try “What changed for groceries this month?”"
  } else if (topic === "unknown" && (!filter.label || !rows.length)) {
    message = "Ask about a merchant, a spending category, your budget or a savings goal."
  }
  return { topic, window, range, filter: filter.label, rows, previous, selectedGoals, message }
}
