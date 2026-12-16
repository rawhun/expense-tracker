"use client"

import { useState } from "react"
import Link from "next/link"
import { ArrowRight, ChevronLeft, ChevronRight, Plus } from "lucide-react"
import { useLedger } from "@/components/Workspace"
import { ExpenseList, CategoryIcon } from "@/components/ExpenseList"
import { expenseHref, Meter } from "@/components/Summary"
import { adjacentPeriod, dayKey, displayDate, periodBounds, shiftDay, type Period } from "@/lib/calendar"
import { money, sum } from "@/lib/ledger"
import { categoryChanges, report, type Report } from "@/lib/reports"

function range(start: Date, end: Date) {
  const last = shiftDay(end, -1)
  const long = (d: Date) => displayDate(d, { day: "numeric", month: "short", year: "numeric" })
  if (dayKey(start) === dayKey(last)) return long(start)
  return (start.getFullYear() === last.getFullYear() ? displayDate(start) : long(start)) + " – " + long(last)
}

function Scenario({ summary }: { summary: Report }) {
  const { data, open } = useLedger()
  const { currency } = data.settings
  const [category, setCategory] = useState(summary.categories[0].name)
  const [percent, setPercent] = useState(15)
  const [goalId, setGoalId] = useState("")
  const selected = summary.categories.find(c => c.name === category) || summary.categories[0]
  const reduction = Math.round(selected.amount * percent / 100)
  const goals = data.goals.filter(g => g.saved < g.target)
  const goal = goals.find(g => g.id === goalId) || goals[0]
  return <section className="panel scenario">
    <h2>What if I spent less?</h2>
    <label className="field">Category
      <select value={selected.name} onChange={e => setCategory(e.target.value)}>
        {summary.categories.map(c => <option key={c.name}>{c.name}</option>)}
      </select>
    </label>
    <label className="field">
      <span className="between">Reduce by <strong>{percent}%</strong></span>
      <input aria-label="Reduce by" type="range" min="0" max="100" step="5" value={percent}
        onChange={e => setPercent(Number(e.target.value))}/>
    </label>
    <div className="scenario-result" aria-live="polite">
      <strong>{money(reduction, currency)}</strong>
      <p>less out of {money(selected.amount, currency)} recorded in this period</p>
    </div>
    {goal && <>
      <label className="field">Put the difference towards
        <select value={goal.id} onChange={e => setGoalId(e.target.value)}>
          {goals.map(g => <option key={g.id} value={g.id}>{g.title}</option>)}
        </select>
      </label>
      <p className="subtle">{money(Math.max(0, goal.target - goal.saved - reduction), currency)} would remain to reach the goal.</p>
    </>}
    <span className="small">Estimate only. No entries or goals change.</span>
    <button className="text-link" onClick={() => open({ type: "budget", category: data.budget ? undefined : selected.name })}>
      {data.budget ? "Review monthly budget" : "Set monthly budget"} <ArrowRight size={15}/>
    </button>
  </section>
}

export default function ReviewPage() {
  const { data, today, open } = useLedger()
  const { currency } = data.settings
  const [period, setPeriod] = useState<Period>("week")
  const [anchor, setAnchor] = useState<Date | null>(null)
  const summary = report(data.expenses, period, anchor || today, today)
  const delta = summary.total - summary.prior
  const recurring = summary.rows.filter(e => e.recurring)
  const unplanned = summary.rows.filter(e => e.impulse)
  const repeat = summary.repeats[0]
  const comparable = summary.previous.length > 0 && summary.rows.length > 0
  const mainChange = categoryChanges(summary.rows, summary.previous)[0]
  const dates = range(summary.start, summary.until)
  return <>
    <header className="page-heading">
      <h1>Review</h1>
      <div className="segmented" aria-label="Review period" role="group">
        {(["day", "week", "month"] as const).map(p => (
          <button key={p} aria-pressed={p === period} onClick={() => {
            setPeriod(p)
            setAnchor(null)
          }}>{p.charAt(0).toUpperCase() + p.slice(1)}</button>
        ))}
      </div>
    </header>
    <div className="review-navigation">
      <button className="icon-btn" aria-label={"Previous " + period}
        onClick={() => setAnchor(adjacentPeriod(summary.start, period, -1))}><ChevronLeft size={17}/></button>
      <button className="range-title" onClick={() => setAnchor(null)} title="Return to current period">{dates}</button>
      <button className="icon-btn" disabled={summary.current} aria-label={"Next " + period}
        onClick={() => {
          const next = adjacentPeriod(summary.start, period, 1)
          setAnchor(dayKey(next) === dayKey(periodBounds(today, period).start) ? null : next)
        }}><ChevronRight size={17}/></button>
    </div>
    {!summary.rows.length ? <section className="panel empty">
      <h2>No expenses recorded for this {period}</h2>
      <button className="btn" onClick={() => open({ type: "expense", day: summary.current ? undefined : dayKey(summary.start) })}>
        <Plus size={17}/>Add expense
      </button>
    </section> : <div className="review-grid">
      <div className="review-column">
        <section className="panel review-total">
          <div className="section-head">
            <h2>{summary.rows.length} {summary.rows.length === 1 ? "expense" : "expenses"}</h2>
            <Link className="text-link" href={expenseHref(summary)}>View all <ArrowRight size={15}/></Link>
          </div>
          <span className="total-value">{money(summary.total, currency)}</span>
          <p className="subtle">{comparable ?
            (delta === 0 ? "Unchanged" : money(Math.abs(delta), currency) + (delta > 0 ? " more" : " less")) +
              " compared with " + range(summary.previousStart, summary.previousEnd) + " (" + money(summary.prior, currency) + ")."
            : "No entries for " + range(summary.previousStart, summary.previousEnd) + " to compare."}</p>
          {comparable && mainChange && <p className="finding">
            {mainChange.name} went from {money(mainChange.prior, currency)} to {money(mainChange.amount, currency)}.
            {" "}<Link className="text-link" href={expenseHref(mainChange.amount ? summary :
              { ...summary, start: summary.previousStart, until: summary.previousEnd }, mainChange.name)}>See purchases</Link>
          </p>}
          {repeat && <p className="finding">{repeat.count} entries for {repeat.name} totalled {money(repeat.amount, currency)}.
            {" "}<Link className="text-link" href={expenseHref(summary) + "&search=" + encodeURIComponent(repeat.name)}>View entries</Link>
          </p>}
        </section>
        <section className="panel">
          <h2>Spending by category</h2>
          <ul className="review-breakdown">
            {summary.categories.map(item => <li key={item.name}>
              <Link href={expenseHref(summary, item.name)}>
                <CategoryIcon category={item.name}/>
                <span>
                  <span className="between">
                    <b>{item.name}</b><strong>{money(item.amount, currency)}</strong>
                  </span>
                  <Meter value={100 * item.amount / summary.total} label={item.name + " share"}/>
                </span>
              </Link>
            </li>)}
          </ul>
        </section>
        {summary.biggest && <section className="panel"><h2>Largest expense</h2>
          <ExpenseList rows={[summary.biggest]}/>
        </section>}
      </div>
      <div className="review-column">
        <Scenario summary={summary}/>
        <section className="panel">
          <h2>Payment methods</h2>
          <dl className="line-totals">
            {summary.payments.map(m => <div className="between" key={m.name}><dt>{m.name}</dt><dd>{money(m.amount, currency)}</dd></div>)}
          </dl>
          {!!(unplanned.length || recurring.length) && <>
            <h2>Tagged purchases</h2>
            <dl className="line-totals">
              <div className="between"><dt>Recurring</dt><dd>{money(sum(recurring), currency)}</dd></div>
              <div className="between"><dt>Unplanned</dt><dd>{money(sum(unplanned), currency)}</dd></div>
            </dl>
          </>}
        </section>
      </div>
    </div>}
  </>
}
