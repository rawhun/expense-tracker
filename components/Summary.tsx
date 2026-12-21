"use client"

import { useState } from "react"
import Link from "next/link"
import { ArrowRight, ArrowUpRight, ChevronLeft, ChevronRight, Pencil, Plus } from "lucide-react"
import { displayDate, dayKey, shiftMonth } from "@/lib/calendar"
import { money, type Currency } from "@/lib/ledger"
import { budgetProgress, goalProgress, type Report } from "@/lib/reports"
import { useLedger } from "./Workspace"
import { Rings, ringPalette } from "./Rings"

export function MonthPicker({ month, onChange }: { month: Date; onChange: (d: Date) => void }) {
  const { today } = useLedger()
  const current = dayKey(shiftMonth(today, 0)) === dayKey(shiftMonth(month, 0))
  return <div className="month-picker">
    <button aria-label="Previous month" className="icon-btn" onClick={() => onChange(shiftMonth(month, -1))}><ChevronLeft size={17}/></button>
    <button aria-label="Return to this month" onClick={() => onChange(shiftMonth(today, 0))}>
      {displayDate(month, { month: "long", year: "numeric" })}
    </button>
    <button aria-label="Next month" className="icon-btn" disabled={current}
      onClick={() => onChange(shiftMonth(month, 1))}><ChevronRight size={17}/></button>
  </div>
}

export function Meter({ value, label }: { value: number; label: string }) {
  const percent = Math.min(100, Math.max(value, 0))
  return <div role="progressbar" className="meter" aria-label={label} aria-valuenow={Math.floor(percent)}>
    <i style={{ width: percent + "%" }}/>
  </div>
}

export function BudgetSummary({ month }: { month: Date }) {
  const { data, today, open } = useLedger()
  const { budget, settings: { currency } } = data
  const progress = budget && budgetProgress(budget, data.expenses, month, today)
  const edit = () => open({ type: "budget" })
  return <section className="panel budget-panel">
    <div className="section-head">
      <h2>{budget?.category ? budget.category + " budget" : "Monthly budget"}</h2>
      {budget && <button className="icon-btn" aria-label="Edit budget" onClick={edit}><Pencil size={16}/></button>}
    </div>
    {budget && progress ? <>
      <div className="budget-stats">
        <Rings items={[{ label: "Budget used", percent: progress.percent, tone: 1 }]} center="value" />
        <div>
          <p className="budget-value">{money(Math.abs(progress.balance), currency)}
            <span>{progress.balance < 0 ? "over" : "left"}</span>
          </p>
          <p className="subtle">{money(progress.spent, currency)} spent of {money(budget.limit, currency)}</p>
        </div>
      </div>
      <p className="budget-caption">
        {progress.perDay !== null && progress.balance > 0
          ? <><strong>{money(progress.perDay, currency)}</strong>{progress.daysLeft === 1 ? " left for today" : " per day · " + progress.daysLeft + " days left"}</>
          : progress.daysLeft === 0 ? "Compared with your current limit" : "Monthly limit reached"}
      </p>
    </> : <div className="budget-empty">
      <p className="subtle">Set a monthly limit to see your remaining daily allowance.</p>
      <button onClick={edit} className="btn secondary"><Plus size={16}/>Set budget</button>
    </div>}
  </section>
}

export function GoalRings() {
  const { data, today } = useLedger()
  const { currency } = data.settings
  const items = data.goals.slice(0, 3).map((g, tone) => ({
    label: g.title, percent: goalProgress(g, today).percent, saved: g.saved, tone, id: g.id,
  }))
  return <section className="panel goal-preview">
    <div className="section-head">
      <h2>Savings goals</h2>
      {items.length > 0 && <Link className="text-link" href="/goals">View all <ArrowRight size={15}/></Link>}
    </div>
    {items.length ? <Link className="goal-link" href="/goals" aria-label="See savings goal progress">
      <Rings items={items}/>
      <ul>
        {items.map(item => <li key={item.id}>
          <span className="ring-label"><i style={{ backgroundColor: ringPalette[item.tone].color }}/>{item.label}</span>
          <span className="ring-figures"><strong>{item.percent}%</strong>{money(item.saved, currency)}</span>
        </li>)}
      </ul>
    </Link> : <div className="goal-link">
      <div className="empty-rings" aria-hidden="true">
        <svg viewBox="0 0 200 200" fill="none" strokeWidth="15">
          {ringPalette.map(({ color }, index) => <circle key={color} cx="100" cy="100" r={88 - index * 20} stroke={color}/>)}
        </svg>
      </div>
      <div className="budget-empty">
        <p className="subtle">Set a savings target to start tracking your progress.</p>
        <Link className="btn secondary" href="/goals?new=1"><Plus size={16}/>New goal</Link>
      </div>
    </div>}
  </section>
}

export function expenseHref(summary: Report, category?: string) {
  const query = new URLSearchParams({ from: dayKey(summary.start), until: dayKey(summary.until) })
  if (category) query.set("category", category)
  return "/expenses?" + query
}

export function CategorySummary({ summary, currency }: { summary: Report; currency: Currency }) {
  const { categories, total } = summary
  const [expanded, setExpanded] = useState(false)
  const top = expanded ? categories : categories.slice(0, 5)
  return <section className="panel breakdown">
    <div className="section-head">
      <h2>By category</h2>
      <Link className="text-link" href={expenseHref(summary)} aria-label="View all expenses by category"><ArrowUpRight size={19}/></Link>
    </div>
    {!total && <p className="subtle">No expenses recorded in this month.</p>}
    {!!total && <>
      <div className="proportions" aria-hidden="true">
        {categories.map((item, i) => <span key={item.name} className={"segment shade-" + i % 6} style={{ width: 100 * item.amount / total + "%" }}/>)}
      </div>
      <ul className="category-list">
        {top.map((item, i) => <li key={item.name}>
          <Link href={expenseHref(summary, item.name)}>
            <span className={"dot shade-" + i % 6}/>
            <span className="clip-text">{item.name}</span>
            <span className="subtle">{Math.round(100 * item.amount / total)}%</span>
            <strong>{money(item.amount, currency)}</strong>
          </Link>
        </li>)}
      </ul>
      {categories.length > 5 && <button className="text-link expand" onClick={() => setExpanded(!expanded)}>
        {expanded ? "Show fewer" : "Show all " + categories.length + " categories"}
      </button>}
    </>}
  </section>
}
