"use client"

import Link from "next/link"
import { useEffect, useMemo, useRef, useState } from "react"
import { ArrowRight, ChevronDown, KeyRound, LoaderCircle, LockKeyhole, Search, ShieldCheck, X } from "lucide-react"
import { useLedger } from "@/components/Workspace"
import { useCoachKey } from "@/components/CoachKey"
import { ExpenseList } from "@/components/ExpenseList"
import { buildEvidence, providerPassages, redact, type Evidence, type Source } from "@/lib/coach/evidence"
import { providerNames, type CoachResponse } from "@/lib/coach/contract"
import { resolveEndpoint } from "@/lib/coach/custom"
import { rerank } from "@/lib/coach/rank"
import { dayKey } from "@/lib/calendar"
import { looksLikeAlert } from "@/lib/payments"

function SourceRow({ item, cited }: { item: Source; cited: boolean }) {
  const { data, open } = useLedger()
  const [expanded, setExpanded] = useState(false)
  const [limit, setLimit] = useState(5)
  const records = useMemo(() => {
    if (!expanded) return []
    const ids = new Set(item.records)
    return data.expenses.filter(e => ids.has(e.id))
  }, [expanded, data.expenses, item.records])
  return <li className="source" id={"source-" + item.id}>
    <button className="source-toggle" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
      <span className={"source-id" + (cited ? " cited" : "")}>{item.id}</span>
      <span>{item.title}{item.records.length > 0 && <small> · {item.records.length} {item.records.length === 1 ? "entry" : "entries"}</small>}</span>
      <ChevronDown size={17}/>
    </button>
    {expanded && <div className="source-detail">
      <p>{item.text}</p>
      {item.destination === "goals" && <Link href="/goals" className="text-link">View goals <ArrowRight size={15}/></Link>}
      {item.destination === "budget" && <button className="text-link" onClick={() => open({ type: "budget" })}>Review budget <ArrowRight size={15}/></button>}
      {records.length > 0 && <ExpenseList rows={records.slice(0, limit)}/>}
      {records.length > limit && <button className="text-link" onClick={() => setLimit(n => n + 10)}>Show more entries</button>}
    </div>}
  </li>
}

function Result({ evidence, question }: { evidence: Evidence; question: string }) {
  const { active, explain } = useCoachKey()
  const [answer, setAnswer] = useState<CoachResponse | null>(null)
  const [waiting, setWaiting] = useState(false)
  const [error, setError] = useState("")
  const [all, setAll] = useState(false)
  const request = useRef<AbortController | null>(null)
  useEffect(() => () => { request.current?.abort() }, [])

  async function generate() {
    if (request.current) return
    const controller = new AbortController()
    request.current = controller
    setWaiting(true)
    setError("")
    try {
      const result = await explain(question, evidence, controller.signal)
      if (!controller.signal.aborted) setAnswer(result)
    } catch (err) {
      if (!controller.signal.aborted) setError(err instanceof Error && !(err instanceof TypeError) && !(err instanceof DOMException)
        ? err.message : "The explanation didn’t finish. Your local totals are still available.")
    } finally {
      if (request.current === controller) {
        request.current = null
        setWaiting(false)
      }
    }
  }

  const cited = answer?.citations || []
  const shown = [...new Set([...cited, ...evidence.ranked.map(s => s.id), ...(all ? evidence.sources.map(s => s.id) : [])])]
  const name = active && (active.provider === "custom" ? "custom model" : providerNames[active.provider])
  const candidates = providerPassages(evidence)
  const preview = active?.provider === "custom" ? rerank(question, candidates) : candidates
  const label = answer?.method === "hybrid" ? "Keyword + semantic search" :
    answer?.method === "keyword-fallback" ? "Keyword search · semantic ranking unavailable" : "Keyword search"
  return <section className="panel coach-result" aria-label="Coach result">
    <div className="between">
      <span className="answer-label">From your ledger</span>
      <span className="small">{evidence.range}</span>
    </div>
    <p className="exact-answer" role="status">{evidence.summary}</p>
    {evidence.note && <p className="subtle">{evidence.note}</p>}
    {evidence.sources.length > 0 && <>
      {answer && <div className="explanation" role="status">
        <strong>Model explanation · {name} · {label}</strong>
        <p>{answer.insight}</p>
        {answer.nextStep && <p>{answer.nextStep}</p>}
        <p className="model-note small">Source references and numeric tokens are checked. Evaluate the interpretation against your ledger.</p>
        <div className="actions">
          {cited.map(id => <a key={id} href={"#source-" + id} className="source-id cited"
            onClick={() => {
              const el = document.getElementById("source-" + id)?.querySelector("button")
              if (el?.getAttribute("aria-expanded") === "false") el.click()
              el?.focus()
            }}>{id}</a>)}
        </div>
      </div>}
      {!answer && active && <div className="consent">
        <p className="small">{active.model} · {active.provider === "custom" ? resolveEndpoint(active.target) : providerNames[active.provider]}</p>
        <details>
          <summary>Preview what goes to {name}</summary>
          <p>Question · {question}</p>
          <ul>{preview.map(f => <li key={f.id}>{f.id} · {f.text}</li>)}</ul>
        </details>
        <p className="small">{active.provider === "custom" && active.target.auth === "none" ? "Your question" : "Your key, question"} and {preview.length} selected {preview.length === 1 ? "source" : "sources"} {active.provider === "custom" ? "go directly to this endpoint from your browser." : "go through this site’s server."} {active.semantic && preview.length > 1 ? "Includes embedding and generation requests. " : ""}Provider charges and data-retention terms may apply.</p>
        {waiting ? <button className="btn secondary" onClick={() => {
          request.current?.abort()
          request.current = null
          setWaiting(false)
        }}><LoaderCircle className="animate-spin" size={16}/>Cancel request</button> :
          <button className="btn" onClick={generate}>Explain with {name}<ArrowRight size={16}/></button>}
        {error && <p role="alert" className="error-copy">{error}</p>}
      </div>}
      <div className="sources-head">
        <h2>Sources</h2><span className="small">Select to inspect</span>
      </div>
      <ul className="source-list">{shown.map(id => {
        const item = evidence.sources.find(s => s.id === id)
        return item ? <SourceRow key={item.id} item={item} cited={cited.includes(item.id)}/> : null
      })}</ul>
      {(shown.length < evidence.sources.length || all) &&
        <button className="text-link" onClick={() => setAll(!all)}>{all ? "Show fewer" : "Show all " + evidence.sources.length + " sources"}</button>}
    </>}
  </section>
}

export default function CoachPage() {
  const { data, today, mode, open, reviewText } = useLedger()
  const { active } = useCoachKey()
  const [draft, setDraft] = useState("")
  const [question, setQuestion] = useState("")
  const [issue, setIssue] = useState("")
  const [receipt, setReceipt] = useState("")
  const prompts = [
    "What changed this month?",
    "What did I spend on food this week?",
    "Which purchases repeat most often?",
    "What are my spending habits over the last 90 days?",
    mode === "demo" ? "What if I spent 20% less on food delivery towards Japan?" : "What if I spent 10% less this month?",
    "How much of my budget is left?",
    "How close am I to my goals?",
  ]
  const evidence = useMemo(() => question ? buildEvidence(question, data, today) : null, [data, today, question])
  function ask(value: string) {
    const text = value.trim()
    if (looksLikeAlert(text)) {
      setDraft("")
      setReceipt("")
      setQuestion("")
      reviewText(text)
      return
    }
    if (text.length < 2 || text !== redact(text)) {
      setQuestion("")
      setIssue("Enter a question without account numbers, keys or contact details.")
      return
    }
    const entry = /^(?:i\s+)?(?:spent|paid|bought|log(?: expense)?|add expense)\b/i.test(text) &&
      /\d/.test(text) && !/\?|^(?:log|add) (?:goal|budget)|\b(?:last|this) (?:week|month)\b/i.test(text)
    if (receipt || entry) {
      setIssue("")
      setQuestion("")
      if (!receipt && /^(?:i\s+)?(?:spent|paid|log|add expense)\s+(?:(?:₹|\$|€|£|rs\.?|inr)\s*)?[\d,.]+[.!]?$/i.test(text)) {
        setReceipt(text)
        setDraft("")
        return
      }
      const value = (receipt ? receipt.replace(/[.!]$/, "") + " on " + text : text).replace(/^(?:add|log) expense /i, "")
      setReceipt("")
      setDraft(value)
      open({ type: "expense", text: value, onSaved: () => { setDraft(""); setQuestion("") } })
      return
    }
    setQuestion(text)
    setDraft(text)
    setIssue("")
  }

  return <>
    <header className="page-heading">
      <h1>Coach</h1>
      <Link href="/settings#coach-key" className="btn secondary">
        <KeyRound size={16}/>{active ? active.provider === "custom" ? "Custom model" : providerNames[active.provider] + " key" : "Add API key"}
      </Link>
    </header>
    <div className="coach-grid">
      <div className="coach-main">
        <section className="panel ask-panel">
          <h2>{receipt ? "What was it for?" : "Ask about your spending"}</h2>
          {receipt && <p className="subtle">{receipt} · Add a description to review this expense.</p>}
          <form className="question" onSubmit={e => { e.preventDefault(); ask(draft) }}>
            <label>
              <Search size={18}/>
              <input aria-label="Ask a question" maxLength={420} value={draft} onChange={e => setDraft(e.target.value)}
                autoComplete="off" placeholder={receipt ? "Tea, milk and bread" : "What did I spend on taxis?"}/>
            </label>
            {(draft || receipt) && <button type="button" aria-label="Clear question" className="icon-btn" onClick={() => {
              setDraft("")
              setReceipt("")
              setQuestion("")
              setIssue("")
            }}><X size={16}/></button>}
            <button className="btn" disabled={!draft.trim()} aria-label={receipt ? "Review expense" : "Search ledger"}>{receipt ? "Review" : "Ask"} <ArrowRight size={16}/></button>
          </form>
          {issue && <p role="alert" className="error-copy">{issue}</p>}
          <span className="small"><LockKeyhole size={14}/> Search here or type “Spent 350” to draft an expense. Only “Explain” sends ledger data to a provider.</span>
        </section>
        {!receipt && (evidence ? <Result key={[question, dayKey(today), active?.provider, evidence.sources.map(s => s.text).join("|")].join(":")}
          evidence={evidence} question={question}/> : <section className="panel starter">
          <h2>Questions to try</h2>
          {prompts.map(q => <button className="prompt-row" key={q} onClick={() => ask(q)}>{q}<ArrowRight size={17}/></button>)}
        </section>)}
      </div>
      <aside className="coach-info panel">
        <div className="coach-art" aria-hidden="true"/>
        <div className="coach-info-copy">
          <h2>{mode === "demo" ? "Demo ledger" : "Your ledger"}</h2>
          <p className="subtle">{data.expenses.length} expenses · {data.goals.length} goals</p>
          <p>Search by merchant, category, payment method or time period. By default, questions use this month.</p>
          <p className="small"><ShieldCheck size={17}/> Read-only access. Personal notes and account IDs stay out of provider requests.</p>
          <Link className="text-link" href="/settings#coach-key">{active ? "Manage key" : "Set up optional explanations"} <ArrowRight size={15}/></Link>
        </div>
      </aside>
    </div>
  </>
}
