"use client"

import { useState } from "react"
import { Check, Goal as Target, Pencil, Plus, Trash2, RotateCcw } from "lucide-react"
import { toast } from "sonner"
import { useLedger } from "@/components/Workspace"
import { Confirm, FormError, Modal, useSubmit } from "@/components/ui/modal"
import { GoalCelebration } from "@/components/GoalCelebration"
import { Rings } from "@/components/Rings"
import { cents, decimal, maxAmount, money, type Goal } from "@/lib/ledger"
import { goalProgress } from "@/lib/reports"
import { displayDate, localDay } from "@/lib/calendar"

type Action = { type: "add" } | { type: "edit" | "fund" | "delete"; goal: Goal }

function GoalDialog({ action, close, celebrate }: { action: Action; close: () => void; celebrate: (goal: Goal) => void }) {
  const { data, busy, change } = useLedger()
  const { currency } = data.settings
  const { run, error } = useSubmit()
  const goal = action.type === "add" ? null : action.goal
  const [id] = useState(() => goal?.id ?? crypto.randomUUID())
  const [title, setTitle] = useState(goal?.title ?? "")
  const [target, setTarget] = useState(goal ? decimal(goal.target) : "")
  const [amount, setAmount] = useState("")
  const [saved, setSaved] = useState(goal ? decimal(goal.saved) : "")
  const [deadline, setDeadline] = useState(goal?.deadline ?? "")
  if (action.type === "delete") return <Confirm title="Delete goal?" description={
    action.goal.title + " and the progress recorded for it will be removed."}
    busy={busy} close={close} confirm={async () => {
      await change({ type: "deleteGoal", id }, action.goal)
      close()
      toast.success("Goal deleted")
    }}/>
  const funding = action.type === "fund"
  const contribution = cents(amount)
  const newSaved = funding ? (goal?.saved ?? 0) + (contribution ?? 0) : cents(saved || "0")
  const newTarget = cents(target)
  const valid = title.trim() && newTarget && newSaved !== null && newSaved <= maxAmount && (!funding || contribution)
  async function submit() {
    if (!valid || !newTarget || newSaved === null || busy) return
    const updated = { id, title: title.trim(), target: newTarget, saved: newSaved, deadline: deadline || null }
    await change(goal ? { type: "editGoal", goal: updated, previous: goal.saved } : { type: "addGoal", goal: updated }, goal ?? undefined)
    close()
    if (updated.saved >= updated.target && (!goal || goal.saved < goal.target)) celebrate(updated)
    else toast.success(funding ? "Savings recorded" : goal ? "Goal updated" : "Goal created")
  }
  return <Modal title={funding ? "Record savings" : goal ? "Edit goal" : "New savings goal"}
    busy={busy} close={close} description={funding ? "Record money you’ve already set aside. No funds will be moved." : undefined}>
    <form className="form-stack" onSubmit={e => { e.preventDefault(); void run(submit) }}>
      {funding && goal ? <>
        <strong>{goal.title}</strong>
        <label className="field">Amount to add ({currency})
          <input required autoFocus inputMode="decimal" placeholder="0.00" value={amount} onChange={e => setAmount(e.target.value)}/>
        </label>
        <p className="subtle">New total {money(newSaved ?? 0, currency)} of {money(goal.target, currency)}</p>
      </> : <>
        <label className="field">Goal name
          <input value={title} autoFocus maxLength={120} required onChange={e => setTitle(e.target.value)} placeholder="Emergency fund"/>
        </label>
        <div className="field-pair even">
          <label className="field">Target ({currency})
            <input inputMode="decimal" placeholder="0.00" value={target} required onChange={e => setTarget(e.target.value)}/>
          </label>
          <label className="field">Already saved ({currency})
            <input inputMode="decimal" placeholder="0.00" value={saved} onChange={e => setSaved(e.target.value)}/>
          </label>
        </div>
        <label className="field">Target date (optional)
          <input type="date" value={deadline} onChange={e => setDeadline(e.target.value)}/>
        </label>
      </>}
      {((funding && amount && !contribution) || (!funding && target && !newTarget) || newSaved === null || newSaved > maxAmount) &&
        <p className="error-copy">Check your amounts. Use up to 10 digits and two decimal places.</p>}
      <FormError error={error}/>
      <div className="form-actions">
        <button type="button" className="btn secondary" onClick={close} disabled={busy}>Cancel</button>
        <button className="btn" disabled={!valid || busy}>{funding ? "Record savings" : goal ? "Save changes" : "Create goal"}</button>
      </div>
    </form>
  </Modal>
}

export default function GoalsClient({ create }: { create: boolean }) {
  const { data, today, open } = useLedger()
  const { goals, settings: { currency }, budget } = data
  const [action, setAction] = useState<Action | null>(create ? { type: "add" } : null)
  const [celebration, setCelebration] = useState<Goal | null>(null)
  const total = goals.reduce((s, g) => s + g.saved, 0)
  return <>
    <header className="page-heading">
      <h1>Goals</h1>
      <div className="actions">
        <button className="btn secondary" onClick={() => open({ type: "budget" })}>{budget ? "Edit budget" : "Set budget"}</button>
        <button className="btn" onClick={() => setAction({ type: "add" })}><Plus size={18}/>New goal</button>
      </div>
    </header>
    {!goals.length ? <section className="panel empty">
      <Target size={30}/><h2>What are you saving for?</h2>
      <p className="subtle">Add a target date to see how much to set aside each week.</p>
      <button className="btn" onClick={() => setAction({ type: "add" })}>Create your first goal</button>
    </section> : <>
      <section className="goal-totals">
        <h2>Saved across {goals.length} {goals.length === 1 ? "goal" : "goals"}</h2>
        <span className="total-value">{money(total, currency)}</span>
      </section>
      <div className="goal-grid">
        {goals.map((g, index) => {
          const status = goalProgress(g, today)
          return <section className="panel goal-panel" key={g.id}>
            <div className="section-head">
              <h2>{g.title}</h2>
              <div className="actions">
                <button aria-label={"Edit " + g.title} className="icon-btn" onClick={() => setAction({ type: "edit", goal: g })}><Pencil size={16}/></button>
                <button aria-label={"Delete " + g.title} className="icon-btn" onClick={() => setAction({ type: "delete", goal: g })}><Trash2 size={16}/></button>
              </div>
            </div>
            <div className="goal-visual">
              <Rings items={[{ percent: status.percent, label: g.title, tone: index }]} center={status.remaining ? "value" : "check"}/>
              <div>
                <p className="funded-amount">{money(g.saved, currency)}</p>
                <p className="subtle">of {money(g.target, currency)}</p>
                <p className="goal-detail">{status.remaining ? money(status.remaining, currency) + " left" : "Goal reached"}
                  {g.deadline && " · " + displayDate(localDay(g.deadline), { day: "numeric", month: "short", year: "numeric" })}
                </p>
              </div>
            </div>
            <div className="goal-action">
              {status.remaining ? <>
                <p className="subtle">
                  {status.days === null ? "Set a date for a weekly plan." : status.days < 0 ? "Target date passed. You can set a new one." :
                    status.days === 0 ? "Due today" : money(status.perWeek!, currency) + " per week"}
                </p>
                <button className="btn secondary" onClick={() => setAction({ type: "fund", goal: g })}>Record savings</button>
              </> : <>
                <span className="done"><Check size={18}/>Complete</span>
                <button className="text-link" onClick={() => setCelebration(g)}><RotateCcw size={15}/>Replay celebration</button>
              </>}
            </div>
          </section>
        })}
      </div>
    </>}
    {celebration && <GoalCelebration goal={celebration} currency={currency} close={() => setCelebration(null)}/>}
    {action && <GoalDialog action={action} celebrate={setCelebration} close={() => {
      if (create) window.history.replaceState(null, "", "/goals")
      setAction(null)
    }}/>}
  </>
}
