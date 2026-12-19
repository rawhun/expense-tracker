"use client"

import { useState } from "react"
import Link from "next/link"
import { z } from "zod"
import { Plus, ReceiptText, Search, SlidersHorizontal, X } from "lucide-react"
import { ExpenseList } from "@/components/ExpenseList"
import { ExportButton } from "@/components/ExportButton"
import { useLedger } from "@/components/Workspace"
import { dayKey, localDay, periodBounds, shiftDay } from "@/lib/calendar"
import { money, sum } from "@/lib/ledger"

type Query = { from?: string; until?: string; category?: string; search?: string }
const dateParam = z.iso.date().catch("")
const stringParam = z.string().max(250).catch("")

export default function ExpensesClient({ params }: { params: Query }) {
  const { data, today, open } = useLedger()
  const [text, setText] = useState(stringParam.parse(params.search))
  const [category, setCategory] = useState(stringParam.parse(params.category))
  const [payment, setPayment] = useState("")
  const [from, setFrom] = useState(dateParam.parse(params.from))
  const [to, setTo] = useState(() => {
    const until = dateParam.parse(params.until)
    return until ? dayKey(shiftDay(localDay(until), -1)) : ""
  })
  const [tag, setTag] = useState("")
  const [advanced, setAdvanced] = useState(!!from || !!to)
  const [limit, setLimit] = useState(30)
  const categories = [...new Set([...data.expenses.map(row => row.category), category])].filter(Boolean).sort()
  const methods = [...new Set(data.expenses.map(row => row.payment))].filter(Boolean).sort()
  const term = text.toLowerCase().trim()
  const rows = data.expenses.filter(e => {
    const date = dayKey(new Date(e.date))
    return (!from || date >= from) && (!to || date <= to) &&
      (!category || e.category.toLowerCase() === category.toLowerCase()) &&
      (!payment || e.payment === payment) &&
      (!tag || (tag === "recurring" ? e.recurring : e.impulse)) &&
      (!term || [e.label, e.category, e.payment, e.note].join(" ").toLowerCase().includes(term))
  })
  const filtered = !!(term || from || to || category || payment || tag)
  function reset() {
    setText("")
    setFrom("")
    setTo("")
    setPayment("")
    setTag("")
    setCategory("")
    setLimit(30)
    setAdvanced(false)
    window.history.replaceState(null, "", "/expenses")
  }
  return <>
    <header className="page-heading">
      <h1>Expenses</h1>
      <div className="actions">
        <Link href="/payments" className="btn secondary"><ReceiptText size={16}/>Payment text</Link>
        <ExportButton rows={rows}/>
        <button className="btn" onClick={() => open({ type: "expense" })}><Plus size={18}/> Add expense</button>
      </div>
    </header>
    <section className="panel history">
      <div className="filters">
        <label className="search-field">
          <Search size={18}/>
          <input aria-label="Search expenses" value={text} onChange={e => setText(e.target.value)}
            placeholder="Search purchases and notes"/>
        </label>
        <select aria-label="Filter category" value={category} onChange={e => setCategory(e.target.value)}>
          <option value="">All categories</option>
          {categories.map(c => <option key={c}>{c}</option>)}
        </select>
        <button className="btn secondary" onClick={() => setAdvanced(!advanced)} aria-expanded={advanced}>
          <SlidersHorizontal size={16}/>Filters{[from || to, payment, tag].filter(Boolean).length > 0 ? " (" + [from || to, payment, tag].filter(Boolean).length + ")" : ""}
        </button>
      </div>
      {advanced && <div className="more-filters">
        <label className="field">From
          <input type="date" value={from} onChange={e => setFrom(e.target.value)} max={to || dayKey(today)}/>
        </label>
        <label className="field">To
          <input type="date" value={to} onChange={e => setTo(e.target.value)} min={from} max={dayKey(today)}/>
        </label>
        <label className="field">Payment method
          <select value={payment} onChange={e => setPayment(e.target.value)}>
            <option value="">All methods</option>
            {methods.map(c => <option key={c}>{c}</option>)}
          </select>
        </label>
        <label className="field">Tag
          <select value={tag} onChange={e => setTag(e.target.value)}>
            <option value="">All tags</option>
            <option value="recurring">Recurring</option><option value="impulse">Unplanned</option>
          </select>
        </label>
        <div className="actions">
          {(["day", "week", "month"] as const).map(p => <button key={p} className="text-link" onClick={() => {
            setFrom(dayKey(periodBounds(today, p).start))
            setTo(dayKey(today))
          }}>{p === "day" ? "Today" : "This " + p}</button>)}
        </div>
      </div>}
      {from && to && from > to && <p role="alert" className="error-copy">The end date is before the start date.</p>}
      <div className="result-summary">
        <div>
          <h2 aria-live="polite">{money(sum(rows), data.settings.currency)}</h2>
          <span>{rows.length} {rows.length === 1 ? "expense" : "expenses"}</span>
        </div>
        {filtered && <button className="text-link" onClick={reset}><X size={15}/>Clear filters</button>}
      </div>
      {rows.length ? <ExpenseList rows={rows.slice(0, limit)} history /> :
        <div className="empty"><ReceiptText size={28}/>
          <strong>{filtered ? "No matching expenses" : "No expenses yet"}</strong>
          <button className="text-link" onClick={filtered ? reset : () => open({ type: "expense" })}>
            {filtered ? "Show all expenses" : "Add your first expense"}
          </button>
        </div>}
      {rows.length > limit && <button className="btn secondary more" onClick={() => setLimit(n => n + 30)}>Show more</button>}
    </section>
  </>
}
