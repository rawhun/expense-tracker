import { type Goal, type Ledger, money, sum } from "../ledger"
import { planQuery } from "./query"
import { normalize } from "./rank"
import { labelRange } from "./window"
import type { Evidence, Source } from "./evidence"

// Hypothetical questions use the same ledger and calendar filters as ordinary
// questions. A goal is optional and must be named. No amounts are transferred.
export function scenario(question: string, data: Ledger, now: Date): Evidence | null {
  const normalized = normalize(question)
  const percent = /(?<![\d.+-])(\d{1,3})\s*(?:%|percent\b)/i
  const isCut = /\b(less|cut|reduce|reduced|lowered|cutting|reducing|stopped|quit|stop|skip|skipped|halve|halved)\b/.test(normalized)
  const isScenario = /\bwhat if\b/.test(normalized) || (isCut && percent.test(question))
  if (!isScenario) return null
  const empty = (summary: string): Evidence => ({ summary, range: "What if", sources: [], ranked: [] })
  const match = question.match(percent)
  const amount = match ? Number(match[1]) :
    /\b(quit|stopped|stop|skip|skipped)\b/.test(normalized) ? 100 : /\b(halve|halved)\b/.test(normalized) ? 50 : 0
  if (!isCut || amount < 1 || amount > 100 || (question.match(/%|\bpercent\b/gi)?.length ?? 0) !== (match ? 1 : 0)) {
    return empty("Try a reduction between 1% and 100%, like “What if I spent 20% less on groceries?”")
  }
  const q = normalize(question.replace(percent, " "))
  const target = q.match(/\b(?:towards?|for my goal|for(?! the |last |this |past |previous )|put (?:the )?(?:savings|difference) into) (?:my )?(.+)$/)?.[1]
  let goal: Goal | undefined
  let spending = q
  if (target) {
    const goalTerm = target.replace(/\bgoal\b/g, "").trim()
    const matches = data.goals.filter(g => normalize(g.title) === goalTerm)
    const possible = matches.length ? matches :
      data.goals.filter(g => goalTerm && (" " + normalize(g.title) + " ").includes(" " + goalTerm + " "))
    if (possible.length !== 1) return empty("Name one savings goal after “towards”, or omit it to see just the difference.")
    goal = possible[0]
    spending = q.slice(0, q.lastIndexOf(target)).replace(/\b(?:towards?|for my goal|for|put (?:the )?(?:savings|difference) into) (?:my )?$/, "")
  }
  const filter = spending.replace(/\b(what if|less|cut|reduce|reduced|lowered|cutting|reducing|stopped|quit|stop|skip|skipped|halve|halved|instead|ordering)\b/g, " ")
  const plan = planQuery("spent " + filter, data, now)
  if (plan.message) return empty(plan.message)
  if (plan.topic !== "spend" && plan.topic !== "category") return empty("Try one spending category or merchant and a percentage reduction.")
  if (!plan.rows.length) return empty("There are no matching purchases for this scenario. Try another period or category.")
  const total = sum(plan.rows)
  const delta = Math.round(total * amount / 100)
  const m = (n: number) => money(n, data.settings.currency)
  const range = labelRange(plan.window.start, plan.window.until)
  const scope = plan.filter || "All spending"
  const summary = scope + " · " + amount + "% less would free up " + m(delta) +
    " from " + m(total) + " recorded in this period."
  const sources: Source[] = [{
    id: "S1", kind: "period", title: scope + " · " + range,
    text: range + ". Hypothetical: " + summary + " Adjusted spending: " + m(total - delta) + ".",
    records: plan.rows.map(row => row.id),
  }]
  let impact = ""
  if (goal) {
    const gap = Math.max(0, goal.target - goal.saved)
    impact = !gap ? goal.title + " is already funded." : delta >= gap
      ? "That would cover the remaining " + m(gap) + " for " + goal.title + "."
      : "Putting it towards " + goal.title + " would leave " + m(gap - delta) + " to save."
    sources.push({
      id: "S2", kind: "goal", title: goal.title, destination: "goals", records: [],
      text: goal.title + " · " + m(goal.saved) + " of " + m(goal.target) + " saved. Hypothetical: " + impact,
    })
  }
  return {
    summary: [summary, impact].filter(Boolean).join(" "), range, sources, ranked: sources,
    note: "Simulation based on past entries. Your actual spending and savings are unchanged.",
  }
}
