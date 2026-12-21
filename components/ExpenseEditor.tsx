"use client"

import { useMemo, useState } from "react"
import Link from "next/link"
import { looksLikeAlert } from "@/lib/payments"
import { ArrowRight, Plus, Split, Trash2, X } from "lucide-react"
import { toast } from "sonner"
import { categories, cents, decimal, money, paymentMethods, type Expense } from "@/lib/ledger"
import { dayKey, expenseInstant } from "@/lib/calendar"
import { blankLine, editDraft, guessCategory, quickDraft, type Draft, type Line } from "@/lib/quick-entry"
import { useLedger } from "./Workspace"
import { Confirm, FormError, Modal, useSubmit } from "./ui/modal"

type Props = { text?: string; day?: string; expense?: Expense; close: () => void; onSaved?: () => void }

export function ExpenseEditor({ text = "", day, expense, close, onSaved }: Props) {
  const { data, change, busy, today, reviewText } = useLedger()
  const { currency } = data.settings
  const [draft, setDraft] = useState<Draft>(() => {
    if (expense) return editDraft(expense)
    const initial = quickDraft(text, new Date(), currency, data.expenses)
    return day && !/\b(?:today|yesterday)\b/i.test(text) ? { ...initial, date: day } : initial
  })
  const [input, setInput] = useState(text)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [manual, setManual] = useState(!!expense || !!text)
  const { run, error, setError } = useSubmit()
  const lines = draft.lines
  const split = lines.length > 1
  const total = cents(draft.total)
  const subtotal = lines.reduce((sum, line) => sum + (cents(line.amount) || 0), 0)
  const difference = total === null ? 0 : total - subtotal
  const canSubmit = lines.every(l => l.label.trim() && cents(l.amount) && l.category.trim())
    && draft.date && draft.date <= dayKey(today)
    && (!draft.total || (total && !difference))
  const choices = useMemo(() => Array.from(new Set([
    ...categories, ...data.expenses.map(row => row.category),
  ])), [data.expenses])

  function updateLine(id: string, patch: Partial<Line>) {
    setDraft(prev => ({ ...prev, lines: prev.lines.map(l => l.id === id ? { ...l, ...patch } : l) }))
  }

  function parse() {
    if (!input.trim()) return
    if (looksLikeAlert(input)) {
      reviewText(input)
      return
    }
    const proposed = quickDraft(input, new Date(), currency, data.expenses)
    if (day && !/\b(?:today|yesterday)\b/i.test(input)) proposed.date = day
    setDraft(proposed)
    setManual(true)
    setError("")
  }

  function addLine() {
    const next = blankLine()
    setDraft({
      ...draft, lines: [...lines, next], hint: undefined,
      total: !split && cents(lines[0].amount) ? lines[0].amount : draft.total,
    })
    if (!split && cents(lines[0].amount)) {
      setDraft(prev => ({ ...prev, lines: prev.lines.map(l => ({ ...l, amount: "" })) }))
    }
  }

  function combine() {
    const label = lines.map(l => l.label).filter(Boolean).join(", ")
    const sameCategory = lines.every(line => line.category === lines[0].category)
    setDraft({
      ...draft, total: "", hint: undefined,
      lines: [{ ...lines[0], label, category: sameCategory ? lines[0].category : "Other",
        amount: draft.total || (subtotal ? decimal(subtotal) : "") }],
    })
  }

  async function submit() {
    if (!canSubmit || busy) return
    const date = expenseInstant(draft.date, new Date(), expense?.date)
    const items = lines.map(line => ({
      id: line.id, label: line.label.trim(), amount: cents(line.amount)!,
      category: line.category.trim(), date, payment: draft.payment.trim(), note: draft.note.trim(),
      recurring: draft.recurring, impulse: draft.impulse,
    }))
    await change(expense ? { type: "editExpense", expense: items[0] } :
      { type: "addExpenses", expenses: items, total }, expense)
    toast.success(expense ? "Expense updated" : money(subtotal, currency) + " recorded")
    onSaved?.()
    close()
  }

  if (expense && confirmDelete) {
    return <Confirm title="Delete expense?" busy={busy} close={() => setConfirmDelete(false)}
      description={expense.label + " · " + money(expense.amount, currency) + " will be removed from your totals."}
      confirm={async () => {
        await change({ type: "deleteExpense", id: expense.id }, expense)
        toast.success("Expense deleted")
        close()
      }} />
  }

  return <Modal title={expense ? "Edit expense" : manual ? "Review expense" : "Add expense"}
    busy={busy} close={close}>
    {!manual && <form className="form-stack" onSubmit={e => { e.preventDefault(); parse() }}>
      <label className="field">What did you spend?
        <input value={input} autoFocus maxLength={500} onChange={e => setInput(e.target.value)}
          placeholder={"Coffee " + money(17500, currency) + " via UPI"} />
      </label>
      <p className="subtle">For several items, include each price. Try “tea 30, lunch 240”.</p>
      <Link className="text-link" href="/payments" onClick={close}>Review a payment text <ArrowRight size={15}/></Link>
      <div className="form-actions">
        <button type="button" className="text-link" onClick={() => setManual(true)}>Enter manually</button>
        <button className="btn" disabled={!input.trim()}>Review <ArrowRight size={16}/></button>
      </div>
    </form>}
    {manual && <form onSubmit={e => { e.preventDefault(); void run(submit) }} className="form-stack">
      <fieldset disabled={busy} className="form-stack">
        {!expense && input && <div className="inline-note"><span>{input}</span>
          <button className="text-link" type="button" onClick={() => setManual(false)}>Rephrase</button>
        </div>}
        {draft.hint && <p className="subtle">{draft.hint}</p>}
        {split && <div className="split-summary">
          <label className="field">Receipt total ({currency})
            <input inputMode="decimal" value={draft.total} placeholder="Optional"
              onChange={e => setDraft({ ...draft, total: e.target.value })}/>
          </label>
          <div aria-live="polite" className="small">
            <strong>{money(subtotal, currency)} allocated</strong>
            {total !== null && <p>{difference === 0 ? "Total matches" :
              money(Math.abs(difference), currency) + (difference > 0 ? " left" : " over")}</p>}
          </div>
        </div>}
        {lines.map((line, i) => (
          <div key={line.id} className={split ? "line-item" : "form-stack"}>
            {split && <button type="button" className="icon-btn" aria-label={"Remove item " + (i + 1)} onClick={() => {
                const remaining = lines.filter(l => l.id !== line.id)
                setDraft({ ...draft, lines: remaining, total: remaining.length > 1 ? draft.total : "", hint: undefined })
              }}><X size={15}/></button>}
            <div className="field-pair">
              <label className="field">Description
                <input autoFocus={!i && !line.label} required maxLength={160}
                  placeholder="Shop or purchase" value={line.label}
                  onChange={e => updateLine(line.id, { label: e.target.value })}
                  onBlur={e => { if (line.category === "Other") updateLine(line.id, { category: guessCategory(e.target.value, data.expenses) }) }}/>
              </label>
              <label className="field">Amount ({currency})
                <input type="text" inputMode="decimal" required placeholder="0.00"
                  value={line.amount} maxLength={20} aria-invalid={!!line.amount && !cents(line.amount)}
                  onChange={e => updateLine(line.id, { amount: e.target.value })}/>
              </label>
            </div>
            {line.amount && !cents(line.amount) && <p className="error-copy">Enter a positive amount with up to two decimal places.</p>}
            <label className="field">Category
              <input value={line.category} list="categories" required maxLength={80}
                onFocus={e => e.currentTarget.select()}
                onChange={e => updateLine(line.id, { category: e.target.value })}/>
            </label>
          </div>
        ))}
        <datalist id="categories">{choices.map(c => <option value={c} key={c}/>)}</datalist>
        {!expense && <div className="actions">
          {lines.length < 20 && <button type="button" className="text-link" onClick={addLine}>
            {split ? <Plus size={15}/> : <Split size={15}/>}{split ? "Add item" : "Split expense"}
          </button>}
          {split && <button type="button" className="text-link" onClick={combine}>Keep one expense</button>}
        </div>}
        <div className="field-pair even">
          <label className="field">Date
            <input required type="date" value={draft.date} max={dayKey(today)}
              onChange={e => setDraft({ ...draft, date: e.target.value })}/>
          </label>
          <label className="field">Paid with
            <input list="payments" placeholder="Optional" maxLength={80} value={draft.payment}
              onChange={e => setDraft({ ...draft, payment: e.target.value })}/>
          </label>
          <datalist id="payments">{paymentMethods.map(p => <option value={p} key={p}/>)}</datalist>
        </div>
        <details className="extra" open={!!expense?.note || !!expense?.recurring || !!expense?.impulse}>
          <summary>Notes and tags</summary>
          <label className="field">Note
            <input maxLength={1000} value={draft.note} onChange={e => setDraft({ ...draft, note: e.target.value })}/>
          </label>
          <div className="actions">
            <label><input type="checkbox" checked={draft.recurring}
              onChange={e => setDraft({ ...draft, recurring: e.target.checked })}/> Recurring</label>
            <label><input type="checkbox" checked={draft.impulse}
              onChange={e => setDraft({ ...draft, impulse: e.target.checked })}/> Unplanned</label>
          </div>
        </details>
      </fieldset>
      <FormError error={error}/>
      <div className="form-actions expense-actions">
        {split && <span className="small" aria-live="polite">{total && difference
          ? money(Math.abs(difference), currency) + (difference > 0 ? " left" : " over")
          : money(subtotal, currency) + " total"}</span>}
        {expense && <button type="button" className="text-link destructive" disabled={busy}
          onClick={() => setConfirmDelete(true)}><Trash2 size={16}/> Delete</button>}
        <button type="button" className="btn secondary" disabled={busy} onClick={close}>Cancel</button>
        <button type="submit" className="btn" disabled={!canSubmit || busy}>
          {busy ? "Saving…" : expense ? "Save changes" : split ? "Save " + lines.length + " items" : "Save expense"}
        </button>
      </div>
    </form>}
  </Modal>
}
