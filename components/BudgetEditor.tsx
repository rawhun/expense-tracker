"use client"

import { useState } from "react"
import { toast } from "sonner"
import { categories, cents, decimal } from "@/lib/ledger"
import { useLedger } from "./Workspace"
import { Confirm, FormError, Modal, useSubmit } from "./ui/modal"

export function BudgetEditor({ category, close }: { category?: string; close: () => void }) {
  const { data, busy, change } = useLedger()
  const { budget, settings } = data
  const [amount, setAmount] = useState(budget ? decimal(budget.limit) : "")
  const [scope, setScope] = useState(category ?? budget?.category ?? "")
  const [remove, setRemove] = useState(false)
  const { error, run } = useSubmit()
  const choices = new Set([...categories, ...data.expenses.map(r => r.category)])
  if (scope) choices.add(scope)
  const limit = cents(amount)
  if (remove) return <Confirm title="Remove monthly budget?" action="Remove"
    description="This leaves your expenses and savings goals in place."
    close={() => setRemove(false)} busy={busy} confirm={async () => {
      await change({ type: "budget", budget: null })
      toast.success("Budget removed")
      close()
    }}/>
  return <Modal title={budget ? "Edit monthly budget" : "Set a monthly budget"} close={close}
    description="Track one limit for all spending or for a single category. It resets on the first of each month."
    busy={busy}>
    <form className="form-stack" onSubmit={e => {
      e.preventDefault()
      if (!limit) return
      void run(async () => {
        await change({ type: "budget", budget: { limit, category: scope || null } })
        toast.success("Budget saved")
        close()
      })
    }}>
      <label className="field">Monthly limit ({settings.currency})
        <input inputMode="decimal" required autoFocus value={amount} placeholder="0.00"
          onChange={e => setAmount(e.target.value)} />
      </label>
      {amount && !limit && <p className="error-copy">Enter a positive amount with up to two decimal places.</p>}
      <label className="field">Include
        <select value={scope} onChange={e => setScope(e.target.value)}>
          <option value="">All spending</option>
          {[...choices].map(c => <option key={c}>{c}</option>)}
        </select>
      </label>
      <FormError error={error}/>
      <div className="form-actions">
        {budget && <button className="text-link destructive" type="button" disabled={busy} onClick={() => setRemove(true)}>Remove</button>}
        <button className="btn secondary" type="button" onClick={close} disabled={busy}>Cancel</button>
        <button className="btn" disabled={!limit || busy}>Save budget</button>
      </div>
    </form>
  </Modal>
}
