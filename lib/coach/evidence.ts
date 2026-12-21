import { dayKey, daysApart, displayDate, shiftDay } from "../calendar"
import { money, sum, type Expense, type Ledger } from "../ledger"
import { budgetProgress, categoryChanges, goalProgress, grouped, inRange } from "../reports"
import { scenario } from "./scenario"
import { planQuery } from "./query"
import { labelRange } from "./window"
import { normalize, rerank, type Passage } from "./rank"

export type Source = Passage & {
  kind: "period" | "purchase" | "merchant" | "category" | "comparison" | "budget" | "goal" | "method" | "pattern"
  title: string
  records: string[]
  destination?: "goals" | "budget"
}
export type Evidence = {
  summary: string
  range: string
  sources: Source[]
  ranked: Source[]
  note?: string
}
export const maxCandidates = 20

export function redact(text: string) {
  return text.normalize("NFKC")
    .replace(/(?:sk-|gsk_|AIza|xai-|gh[pousr]_)[A-Za-z0-9_-]{8,}/gi, "[key removed]")
    .replace(/\b(?:Bearer|api\s*key)\s*[:=]?\s+[A-Za-z0-9_./+-]{12,}\b/gi, "[key removed]")
    .replace(/\b[\w.%+-]+@[\w.-]+\.[a-z]{2,}\b/gi, "[email removed]")
    .replace(/[\w.%+-]+@[\w.-]+/g, "[address removed]")
    .replace(/\b(?:otp|pin|cvv|cvc|passcode|verification code)\s*[:=-]?\s*\d{3,8}\b/gi, "[security code removed]")
    .replace(/\b(?:account|acct|a\/c|card|utr|txn|ref(?:erence)?)\s*(?:no\.?|number|id|#|ending)?\s*[:=-]?\s*(?:x+|\*+)?\d{4,}\b/gi, "[reference removed]")
    .replace(/\b(?:\d[ -]?){10,}\b/g, "[number removed]")
    .replace(/[\p{Cc}\p{Cf}]/gu, " ").trim()
}

export function providerPassages(evidence: Evidence): Passage[] {
  return evidence.sources.map(({ id, kind, text }) => ({ id, kind, text: redact(text).slice(0, 480) }))
}

export function buildEvidence(question: string, data: Ledger, now: Date): Evidence {
  const hypothetical = scenario(question, data, now)
  if (hypothetical) return hypothetical
  const plan = planQuery(question, data, now)
  const { rows, previous, filter, topic, window } = plan
  const sources: Source[] = []
  const m = (n: number) => money(n, data.settings.currency)
  const add = (kind: Source["kind"], title: string, text: string, records: Expense[] = [], destination?: Source["destination"]) => {
    if (sources.length >= maxCandidates) return
    sources.push({ id: "S" + (sources.length + 1), title, kind, text, records: records.map(e => e.id), destination })
  }
  let range = plan.range
  const empty = (summary: string): Evidence => ({ summary, range, sources: [], ranked: [] })
  const finish = (summary: string, note?: string): Evidence => ({
    summary, range, sources, ranked: rerank(question, sources, undefined, 5), note,
  })
  if (plan.message) return empty(plan.message)

  if (topic === "goals") {
    range = "Current savings goals"
    if (!data.goals.length) return empty("No savings goals yet. Add a goal and a target to see the gap.")
    const candidates = plan.selectedGoals.length ? plan.selectedGoals : data.goals
    const nearest = /\b(closest|nearest|almost)\b/.test(normalize(question))
    const goals = nearest ? candidates.filter(g => g.saved < g.target)
      .sort((a, b) => b.saved / b.target - a.saved / a.target).slice(0, 1) : candidates
    if (!goals.length) return empty("All matching goals are fully funded.")
    const total = goals.reduce((acc, g) => acc + g.saved, 0)
    const remaining = goals.reduce((acc, g) => acc + Math.max(0, g.target - g.saved), 0)
    const overview = m(total) + " recorded across " + goals.length + (goals.length === 1 ? " goal. " : " goals. ") +
      m(remaining) + " remains to fund them."
    if (goals.length > 1) add("goal", "All savings goals", overview, [], "goals")
    for (const goal of goals.slice(0, maxCandidates)) {
      const status = goalProgress(goal, now)
      const schedule = !status.remaining ? "Target reached." :
        status.days === null ? "No deadline recorded." : status.days < 0 ? "Deadline passed." :
        status.days === 0 ? "Due today." :
        "By " + goal.deadline + ", " + m(status.perWeek!) + " per week over " + status.weeks +
        (status.weeks === 1 ? " payment." : " payments.")
      add("goal", goal.title, goal.title + " has " + m(goal.saved) + " of " + m(goal.target) +
        " saved (" + status.percent + "%). " + m(status.remaining) + " remaining. " + schedule, [], "goals")
    }
    return finish(sources[0].text, nearest ? "Ranked by percentage funded, excluding completed goals." : undefined)
  }

  if (topic === "budget") {
    const budget = data.budget
    if (!budget) return empty("No monthly limit is set. Pick one in the overview to calculate what’s left.")
    const month = new Date(now.getFullYear(), now.getMonth(), 1, 12)
    const progress = budgetProgress(budget, data.expenses, now, now)
    const relevant = inRange(data.expenses, month, shiftDay(now, 1)).filter(e =>
      !budget.category || e.category.toLowerCase() === budget.category.toLowerCase())
    const scope = budget.category ?? "All spending"
    range = labelRange(month, shiftDay(now, 1))
    const text = scope + " · " + m(progress.spent) + " recorded against " + m(budget.limit) + ". " +
      (progress.balance < 0 ? m(-progress.balance) + " over the monthly limit." :
        m(progress.balance) + " left, or " + m(progress.perDay!) + " per day including today.")
    add("budget", scope + " limit", text, relevant, "budget")
    add("budget", "Monthly pace", "A uniform daily pace would total " + m(progress.pace) + " through today. " +
      (progress.spent === progress.pace ? "On pace. " : m(Math.abs(progress.pace - progress.spent)) +
        (progress.spent > progress.pace ? " above" : " below") + " that pace. ") + progress.daysLeft + " days left including today.", relevant, "budget")
    return finish(text, "Based on your current monthly limit and logged purchases only.")
  }

  if (!rows.length && !(topic === "changes" && previous.length)) {
    return empty(filter ? "No matching entries for “" + filter + "” in this period. Try another description or date." :
      "No expenses were recorded for this period. Choose another date range.")
  }
  const prefix = filter ? filter + " · " : ""
  const total = sum(rows)
  const previousTotal = sum(previous)
  const delta = total - previousTotal
  const amount = prefix + m(total) + " across " + rows.length + (rows.length === 1 ? " purchase" : " purchases") +
    " from " + range + "."
  const priorRange = labelRange(window.before, window.previousEnd)
  const comparison = previous.length
    ? (delta === 0 ? "Unchanged" : m(Math.abs(delta)) + (delta > 0 ? " more" : " less")) +
      " than " + m(previousTotal) + " recorded for " + priorRange + "."
    : "There are no records for " + priorRange + " to compare."
  const groups = grouped(rows, "category")
  const frequent = grouped(rows, "label").filter(g => g.count > 1)
    .sort((a, b) => b.count - a.count || b.amount - a.amount)
  const largest = rows.slice().sort((a, b) => b.amount - a.amount)
  let summary = topic === "largest" ?
    "The largest recorded purchase was " + largest[0].label + " at " + m(largest[0].amount) + " on " + dayKey(new Date(largest[0].date)) + "." :
    topic === "repeats" ? frequent.length ?
      frequent[0].name + " appears " + frequent[0].count + " times, totalling " + m(frequent[0].amount) + "." :
      "No purchase description appears more than once in this period." :
    topic === "changes" ? amount + " " + comparison : amount
  const days = daysApart(window.start, window.until)
  const topCategory = groups[0]
  const perTransaction = /\b(per (purchase|transaction|expense)|average (purchase|transaction|expense))\b/.test(normalize(question))
  let note: string | undefined
  if (topic === "peak") {
    const dates = new Map<string, number>()
    for (const row of rows) {
      const day = dayKey(new Date(row.date))
      dates.set(day, (dates.get(day) ?? 0) + row.amount)
    }
    const [date, spent] = [...dates].sort((a, b) => b[1] - a[1])[0]
    summary = prefix + "The highest daily total was " + m(spent) + " on " + date + "."
  } else if (topic === "average") {
    summary = prefix + (perTransaction
      ? m(Math.round(total / rows.length)) + " per purchase across " + rows.length + " entries."
      : m(Math.round(total / days)) + " per calendar day across " + days + (days === 1 ? " day." : " days."))
    if (!perTransaction) note = "Includes days without entries. Only recorded expenses count towards the total."
  } else if (topic === "category") {
    summary = topCategory.name + " led spending at " + m(topCategory.amount) + " (" +
      Math.round(topCategory.amount * 100 / total) + "% of " + m(total) + ")."
  }
  // Only call something a pattern when the same label recurs on separate dates.
  const visitDays = new Map<string, Set<string>>()
  for (const row of rows) {
    const label = row.label.toLowerCase()
    if (!visitDays.has(label)) visitDays.set(label, new Set())
    visitDays.get(label)!.add(dayKey(new Date(row.date)))
  }
  const routine = frequent.find(group => (visitDays.get(group.name.toLowerCase())?.size ?? 0) >= 3)
  const routineRows = routine ? rows.filter(e => e.label.toLowerCase() === routine.name.toLowerCase()) : []
  const activeDays = routine ? visitDays.get(routine.name.toLowerCase())!.size : 0
  let habit = ""
  if (routine) {
    const byDay = new Map<string, Set<string>>()
    for (const row of routineRows) {
      const date = new Date(row.date)
      const weekday = displayDate(date, { weekday: "long" })
      if (!byDay.has(weekday)) byDay.set(weekday, new Set())
      byDay.get(weekday)!.add(dayKey(date))
    }
    const [day, dates] = [...byDay].sort((a, b) => b[1].size - a[1].size)[0]
    habit = routine.name + " appears on " + activeDays + " different days" +
      (dates.size >= 3 ? ", including " + dates.size + " " + day + "s" : "") + ", totalling " + m(routine.amount) + "."
  }
  if (topic === "habits") {
    summary = habit || "No purchase description shows up on three different days in this period."
    note = routine ? "Check the entries for a purchase you’d like to make less often." :
      "Try a longer period, such as the last 90 days."
  }
  const aggregate = ["peak", "average", "category", "habits", "repeats", "largest"].includes(topic)
    ? amount + " " + summary : amount
  add("period", (filter || "Spending") + " · " + range, aggregate, rows)
  if (topic === "category") add("category", topCategory.name, summary,
    rows.filter(e => e.category.toLowerCase() === topCategory.name.toLowerCase()))
  if (topic === "habits" && habit) add("pattern", routine!.name + " routine", habit, routineRows)
  if (topic === "largest") add("purchase", largest[0].label, summary, [largest[0]])
  if (topic === "repeats") add("pattern", "Repeat purchases", summary, frequent.length ?
    rows.filter(e => e.label.toLowerCase() === frequent[0].name.toLowerCase()) : rows)
  if (previous.length) {
    add("comparison", priorRange, comparison, previous)
    for (const item of categoryChanges(rows, previous).slice(0, 3)) {
      const matches = [...rows, ...previous].filter(e => e.category.toLowerCase() === item.name.toLowerCase())
      add("comparison", item.name + " change",
        item.name + " · " + m(item.prior) + " for " + priorRange + " and " + m(item.amount) +
        " for " + range + ". Difference " + m(Math.abs(item.amount - item.prior)) +
        (item.amount > item.prior ? " more." : " less."), matches)
    }
  }
  if (habit && topic !== "habits" && topic !== "repeats") add("pattern", routine!.name + " routine", habit, routineRows)
  for (const item of groups.slice(topic === "category" ? 1 : 0, 4)) {
    add("category", item.name, item.name + " · " + m(item.amount) + " across " + item.count +
      " entries (" + (total ? Math.round(item.amount * 100 / total) : 0) + "% of matching spend).",
    rows.filter(e => e.category.toLowerCase() === item.name.toLowerCase()))
  }
  for (const item of frequent.slice(0, 3)) {
    if (topic === "repeats" && item === frequent[0]) continue
    add("merchant", item.name, item.name + " · " + item.count + " purchases totalling " + m(item.amount) +
      ", averaging " + m(Math.round(item.amount / item.count)) + ".",
    rows.filter(e => e.label.toLowerCase() === item.name.toLowerCase()))
  }
  for (const method of grouped(rows, "payment").slice(0, 3)) {
    add("method", method.name, method.name + " · " + m(method.amount) + " across " + method.count + " entries.",
      rows.filter(e => (e.payment || "Unspecified").toLowerCase() === method.name.toLowerCase()))
  }
  for (const item of largest.slice(topic === "largest" ? 1 : 0, 6)) {
    add("purchase", item.label, [dayKey(new Date(item.date)), item.label, item.category, m(item.amount)].join(" · "), [item])
  }
  const ranked = finish(summary, note)
  if (["largest", "repeats", "changes", "category", "habits"].includes(topic) && sources[1]) {
    ranked.ranked = [sources[0], sources[1], ...ranked.ranked.filter(s => !["S1", "S2"].includes(s.id))].slice(0, 5)
  }
  return ranked
}
