"use client"

import { useState } from "react"
import Link from "next/link"
import { ArrowDownRight, ArrowRight, ArrowUpRight, MessageCircle, Plus, ReceiptText } from "lucide-react"
import { useLedger } from "@/components/Workspace"
import { BudgetSummary, CategorySummary, GoalRings, MonthPicker, expenseHref } from "@/components/Summary"
import { ExpenseList } from "@/components/ExpenseList"
import { SpendingChart } from "@/components/SpendingChart"
import { dayKey, displayDate, shiftDay, shiftMonth } from "@/lib/calendar"
import { money } from "@/lib/ledger"
import { report } from "@/lib/reports"
import { looksLikeAlert } from "@/lib/payments"

export default function Dashboard() {
  const { today, data, open, mode } = useLedger()
  const [pastMonth, setPastMonth] = useState<Date | null>(null)
  const [text, setText] = useState("")
  const anchor = pastMonth ?? today
  const { currency } = data.settings
  const month = report(data.expenses, "month", anchor, today)
  const currentDay = report(month.rows, "day", today, today)
  const difference = month.total - month.prior
  const prevDate = shiftDay(month.previousEnd, -1)
  const comparison = month.current ? (prevDate.getDate() > 1 ? "1–" : "") + displayDate(prevDate) : displayDate(prevDate, { month: "long" })
  const add = (input?: string) => {
    if (input && looksLikeAlert(input)) setText("")
    open({
      type: "expense", text: input, day: month.current ? undefined : dayKey(month.start),
      onSaved: input ? () => setText("") : undefined,
    })
  }
  return (
    <>
      <header className="page-heading">
        <h1>Overview</h1>
        <div className="actions">
          <MonthPicker month={anchor} onChange={date => setPastMonth(dayKey(shiftMonth(today, 0)) === dayKey(date) ? null : date)}/>
          <button className="btn" onClick={() => add()}><Plus size={18}/> Add expense</button>
        </div>
      </header>
      <div className="overview">
        <section className="total-panel">
          <div className="total-head">
            <div>
              <h2>{month.current ? "Spent this month" : "Total spent"}</h2>
              <Link className="total-value" aria-label={"View expenses totalling " + money(month.total, currency)}
                href={expenseHref(month)}>{money(month.total, currency)}</Link>
              <div className="comparison">
                {month.previous.length > 0 && month.rows.length > 0 ? <>
                  <span className={difference > 0 ? "up" : "down"}>
                    {difference > 0 ? <ArrowUpRight size={15}/> : difference < 0 ? <ArrowDownRight size={15}/> : null}
                    {difference === 0 ? "No change" : money(Math.abs(difference), currency) + (difference > 0 ? " more" : " less")}
                  </span>
                  <span>vs {comparison}</span>
                </> : <span>{month.rows.length} {month.rows.length === 1 ? "expense" : "expenses"} recorded</span>}
              </div>
            </div>
          </div>
          <div className="overview-today">
            {month.current ? <Link className="today-total" href={expenseHref(currentDay)}>
              <span>Today</span><strong>{money(currentDay.total, currency)}</strong>
            </Link> : <span className="today-total">{month.rows.length} expenses</span>}
            <Link className="ask-link" href="/coach"><MessageCircle size={16}/> Ask coach</Link>
          </div>
        </section>
        <GoalRings/>
        <section className="panel chart-panel">
          <div className="section-head">
            <h2>Spending trend</h2>
            <Link href="/review" className="text-link">Review <ArrowRight size={15}/></Link>
          </div>
          {month.rows.length || month.previous.length ?
            <SpendingChart month={month} expenses={data.expenses} currency={currency}/> :
            <div className="empty">
              <ReceiptText size={28}/>
              <strong>{data.expenses.length ? "No expenses this month" : "Record your first purchase"}</strong>
              <button className="text-link" onClick={() => add()}>Add expense <ArrowRight size={15}/></button>
            </div>}
        </section>

        <BudgetSummary month={anchor}/>
        <section className="panel recent-panel">
          <div className="section-head">
            <h2>Recent expenses</h2>
            <Link href={expenseHref(month)} className="text-link">View all <ArrowRight size={15}/></Link>
          </div>
          <form className="quick-entry" onSubmit={e => {
            e.preventDefault()
            if (text.trim()) add(text)
          }}>
            <ReceiptText size={18} aria-hidden="true"/>
            <input value={text} maxLength={2000} onChange={e => setText(e.target.value)}
              autoComplete="off" spellCheck={false}
              aria-label="Quick expense" placeholder={"Try “Coffee " + money(16000, currency) + "”"} />
            <button className="icon-btn" aria-label="Review expense" disabled={!text.trim()}><ArrowRight size={17}/></button>
          </form>
          <Link href="/payments" className="text-link payment-entry-link">Review a payment text <ArrowRight size={14}/></Link>
          {month.rows.length > 0 ? <ExpenseList rows={month.rows.slice(0, 5)}/> :
            <p className="subtle">Enter a description and amount above to review a purchase.</p>}
        </section>
        <CategorySummary summary={month} currency={currency}/>
      </div>
      {mode === "demo" && <p className="demo-foot">These are sample purchases. Changes stay in this tab. <Link href="/settings">Manage demo</Link></p>}
    </>
  )
}
