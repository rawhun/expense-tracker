"use client"

import Link from "next/link"
import { useEffect, useState } from "react"
import { ArrowLeft, ArrowRight, Check, LockKeyhole, MessageSquareText, ReceiptText } from "lucide-react"
import { useLedger } from "@/components/Workspace"
import { FormError, useSubmit } from "@/components/ui/modal"
import { dayKey, expenseInstant } from "@/lib/calendar"
import { categories, cents, decimal, money, paymentMethods, type Currency } from "@/lib/ledger"
import { looksLikeAlert, paymentFromFragment, parsePayment, type Payment } from "@/lib/payments"
import { guessCategory } from "@/lib/quick-entry"
import { canSignIn } from "@/lib/supabase/config"

const samples: Record<Currency, string> = {
  INR: "Paid ₹350.50 to Blue Tokai via UPI. Ref 908123. Avl Bal ₹6,450.20",
  EUR: "Spent €12.80 at Café Noir using your debit card.",
  GBP: "Paid £15.50 to Northside Bakery with your credit card.",
  USD: "Your card was charged $9.75 at Corner Coffee. Remaining balance $125.50.",
}

function Destination() {
  const { mode, busy, email, switchMode, refresh, syncIssue } = useLedger()
  const [waiting, setWaiting] = useState(false)
  const [checking, setChecking] = useState(false)
  if (mode === "account") return <p className="small">{syncIssue ? "Account sync needs attention before saving" : "Saving to your account · " + email}</p>
  return <div className="payment-destination">
    <p>{mode === "demo" ? "Demo only. Switch to your own ledger to keep this payment." : "Saving on this device only."}</p>
    <div className="actions">
      {mode === "demo" && <button className="text-link" type="button" disabled={busy || checking}
        onClick={() => switchMode("local", true)}>Use this device</button>}
      {canSignIn && <a className="text-link" href="/login" target="_blank" rel="noopener noreferrer"
        onClick={() => setWaiting(true)}>Sign in in a new tab</a>}
      {waiting && <button type="button" disabled={busy || checking} className="btn secondary"
        onClick={async () => { setChecking(true); await refresh(); setChecking(false) }}>
        {checking ? "Checking…" : "I’ve signed in"}
      </button>}
    </div>
    {waiting && <p className="small">After signing in, come back here and choose “I’ve signed in”. Check your details again before saving.</p>}
    {!waiting && canSignIn && <p className="small">Choose your ledger before editing the draft.</p>}
  </div>
}

function Draft({ payment, finish }: { payment: Payment; finish: (note?: string) => void }) {
  const { data, today, change, mode, busy, open, syncIssue } = useLedger()
  const { currency } = data.settings
  const { run, error } = useSubmit()
  const [label, setLabel] = useState(payment.merchant)
  const [value, setValue] = useState(decimal(payment.amount))
  const [date, setDate] = useState(payment.date ?? dayKey(today))
  const [method, setMethod] = useState<string>(payment.method)
  const [category, setCategory] = useState("")
  const [confirmed, setConfirmed] = useState(false)
  const amount = cents(value)
  const categoryHint = guessCategory(label, data.expenses)
  const choices = new Set([...categories, ...data.expenses.map(e => e.category)])
  const clean = label.trim()
  const sensitive = looksLikeAlert(clean) || /@|\d{6,}|\b(?:\d[ -]){5}\d/.test(clean)
  const alreadySaved = data.expenses.some(e => e.id === payment.id)
  const duplicate = data.expenses.find(e => e.amount === amount && dayKey(new Date(e.date)) === date &&
    e.label.trim().toLowerCase() === clean.toLowerCase())
  const valid = !syncIssue && !alreadySaved && !sensitive && clean && amount && date && date <= dayKey(today)
    && currency === payment.currency && (!duplicate || confirmed)
  async function submit() {
    if (!valid || !amount || busy) return
    await change({ type: "addExpenses", total: null, expenses: [{
      id: payment.id, label: clean, amount, date: expenseInstant(date, new Date()),
      category: category || categoryHint, payment: method, note: "", recurring: false, impulse: false,
    }] })
    finish(money(amount, currency) + " recorded" + (mode === "demo" ? " in the demo." : "."))
  }

  if (alreadySaved) return <div className="panel form-stack">
    <h2>Already recorded</h2>
    <p>This draft has already been saved. No new expense was added.</p>
    <button onClick={() => finish()} className="btn secondary">Back to payment texts</button>
  </div>
  if (currency !== payment.currency) return <div className="panel form-stack">
    <h2>Different currency</h2>
    <p>This alert is for {money(payment.amount, payment.currency)}. Your ledger uses {currency}. Enter the amount you were charged in {currency} manually.</p>
    <Destination/>
    <div className="form-actions">
      <button onClick={() => finish()} className="text-link">Discard</button>
      <button onClick={() => { finish(); open({ type: "expense" }) }} className="btn">Add manually</button>
    </div>
  </div>
  return <form className="panel form-stack" autoComplete="off" onSubmit={event => { event.preventDefault(); void run(submit) }}>
    <fieldset disabled={busy} className="form-stack">
      <Destination/>
      <label className="field">Where did you pay?
        <input autoFocus={!label} required maxLength={100} placeholder="Shop, person or purchase"
          value={label} onChange={event => { setLabel(event.target.value); setConfirmed(false) }}/>
      </label>
      {sensitive && <p className="error-copy" role="alert">Enter a short name without account or contact details.</p>}
      <div className="field-pair even">
        <label className="field">Amount ({currency})
          <input required inputMode="decimal" maxLength={20} value={value}
            onChange={event => { setValue(event.target.value); setConfirmed(false) }}/>
        </label>
        <label className="field">Date
          <input required type="date" max={dayKey(today)} value={date}
            onChange={event => { setDate(event.target.value); setConfirmed(false) }}/>
        </label>
      </div>
      {value && !amount && <p className="error-copy">Enter a positive amount with up to two decimal places.</p>}
      {date > dayKey(today) && <p className="error-copy">Choose today or an earlier date.</p>}
      {!payment.date && <p className="small">No exact date found. Check the date before saving.</p>}
      <div className="field-pair even">
        <label className="field">Category
          <select value={category || categoryHint} onChange={event => setCategory(event.target.value)}>
            {[...choices].map(c => <option key={c}>{c}</option>)}
          </select>
        </label>
        <label className="field">Paid with
          <select value={method} onChange={event => setMethod(event.target.value)}>
            <option value="">Not specified</option>
            {[...paymentMethods, "Card"].map(m => <option key={m}>{m}</option>)}
          </select>
        </label>
      </div>
      {duplicate && <label className="inline-note">
        <input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)}/>
        A matching expense exists for this date. This is a separate payment.
      </label>}
    </fieldset>
    <FormError error={error}/>
    <div className="form-actions">
      <button type="button" disabled={busy} onClick={() => finish()} className="text-link">Discard</button>
      <button className="btn" disabled={!valid || busy}><Check size={16}/>{busy ? "Saving…" : mode === "demo" ? "Save to demo" : "Save expense"}</button>
    </div>
  </form>
}

export default function PaymentsPage() {
  const { data, incoming, setIncoming, open } = useLedger()
  const [raw, setRaw] = useState("")
  const [saved, setSaved] = useState("")
  const sample = samples[data.settings.currency]
  const payment = incoming?.payment
  useEffect(() => {
    function receive() {
      const hash = window.location.hash
      if (!hash || hash === "#main") return
      window.history.replaceState(window.history.state, "", window.location.pathname)
      setRaw("")
      setSaved("")
      setIncoming(paymentFromFragment(hash))
    }
    function clear() { setRaw(""); setIncoming(null) }
    receive()
    window.addEventListener("hashchange", receive)
    window.addEventListener("pagehide", clear)
    return () => {
      window.removeEventListener("hashchange", receive)
      window.removeEventListener("pagehide", clear)
    }
  }, [setIncoming])
  function finish(note = "") {
    setRaw("")
    setIncoming(null)
    setSaved(note)
  }
  return <div className="payment-page">
    <Link href="/expenses" className="text-link"><ArrowLeft size={16}/>Expenses</Link>
    <header className="payment-heading">
      <span><MessageSquareText size={24}/></span>
      <div>
        <h1>{payment ? "Review payment" : "Payment text"}</h1>
        <p className="subtle">{payment ? "Check the details before saving." : "Turn a payment alert into one expense."}</p>
      </div>
    </header>
    {payment ? <Draft key={payment.id} payment={payment} finish={finish}/> :
      <form className="panel form-stack" autoComplete="off" onSubmit={e => {
        e.preventDefault()
        setIncoming(parsePayment(raw))
        setRaw("")
        setSaved("")
      }}>
        {saved && <div className="inline-note" role="status"><span>{saved}</span><Link href="/expenses" className="text-link">View expenses</Link></div>}
        <label className="field">Paste one payment alert
          <textarea placeholder={sample} value={raw} rows={4} autoCorrect="off" autoCapitalize="none"
            onChange={e => { setRaw(e.target.value); setIncoming(null); setSaved("") }}
            autoComplete="off" spellCheck={false} maxLength={2000} required/>
        </label>
        <p className="small">Use a completed debit, card or UPI payment. Never paste a PIN or verification code.</p>
        <FormError error={incoming?.error || ""}/>
        <div className="form-actions">
          <button type="button" className="text-link" onClick={() => {
            finish()
            setRaw(raw ? "" : sample)
          }}>{raw ? "Clear text" : "Try a sample"}</button>
          <button className="btn" disabled={!raw.trim()}>Review payment <ArrowRight size={16}/></button>
        </div>
      </form>}
    <div className="payment-foot">
      <LockKeyhole size={17}/>
      <p>Text is parsed on this device, without AI. Only the fields you confirm are saved.</p>
    </div>
    {!payment && <button type="button" className="text-link" onClick={() => { finish(); open({ type: "expense" }) }}>
      <ReceiptText size={16}/>Add an expense manually
    </button>}
  </div>
}
