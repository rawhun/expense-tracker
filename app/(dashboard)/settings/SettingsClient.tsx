"use client"

import Link from "next/link"
import { useTheme } from "next-themes"
import { useState } from "react"
import { toast } from "sonner"
import { logout } from "@/app/(auth)/actions"
import { useLedger } from "@/components/Workspace"
import { ExportButton } from "@/components/ExportButton"
import { CoachKeySettings, useCoachKey } from "@/components/CoachKey"
import { Confirm, FormError, useSubmit } from "@/components/ui/modal"
import { currencies, type Currency } from "@/lib/ledger"
import { canSignIn } from "@/lib/supabase/config"

export default function SettingsClient() {
  const { data, mode, busy, email, switchMode, change, clear } = useLedger()
  const { theme, setTheme } = useTheme()
  const { disconnect } = useCoachKey()
  const [name, setName] = useState(data.settings.name)
  const [currency, setCurrency] = useState(data.settings.currency)
  const [confirm, setConfirm] = useState(false)
  const { error, run } = useSubmit()
  const changed = currency !== data.settings.currency || name.trim() !== data.settings.name
  const isDemo = mode === "demo"
  return <>
    <header className="page-heading"><h1>Settings</h1></header>
    <div className="settings-grid">
      <div className="review-column">
      <section className="panel">
        <h2>Preferences</h2>
        <form className="form-stack" onSubmit={e => {
          e.preventDefault()
          void run(async () => {
            await change({ type: "settings", settings: { name: name.trim(), currency } })
            setName(name.trim())
            toast.success("Preferences saved")
          })
        }}>
          <label className="field">Name
            <input value={name} maxLength={80} onChange={e => setName(e.target.value)} autoComplete="given-name"/>
          </label>
          <label className="field">Display currency
            <select value={currency} onChange={e => setCurrency(e.target.value as Currency)}>
              {currencies.map(c => <option key={c} value={c}>{new Intl.DisplayNames("en", { type: "currency" }).of(c)} ({c})</option>)}
            </select>
          </label>
          <p className="subtle">Changing the symbol leaves past amounts unchanged. There’s no currency conversion.</p>
          <label className="field">Appearance
            <select value={theme || "system"} onChange={e => setTheme(e.target.value)}>
              <option value="system">Match device</option>
              <option value="light">Light</option>
              <option value="dark">Dark</option>
            </select>
          </label>
          <FormError error={error}/>
          <button className="btn" disabled={busy || !changed}>Save preferences</button>
        </form>
      </section>
        <section className="panel">
          <h2>{isDemo ? "Demo" : mode === "account" ? "Your account" : "On this device"}</h2>
          <p className="subtle">{isDemo ? "Sample purchases and any edits stay in this tab. Your own ledger is separate." :
            mode === "local" ? "Saved in this browser only. Other people using this browser profile can see your entries. Clearing site data removes them." :
            "Signed in as " + email + ". Your ledger syncs with Supabase."}</p>
          {mode !== "account" ? <div className="actions">
            <button disabled={busy} className="btn" onClick={() => switchMode(isDemo ? "local" : "demo")}>
              {isDemo ? "Use my own data" : "View demo"}
            </button>
            {canSignIn && <Link href="/login" className="text-link">Sign in</Link>}
          </div> : <form action={logout} onSubmit={() => { disconnect(); sessionStorage.removeItem("habitcoach.signedIn") }}>
            <button type="submit" className="btn secondary">Sign out</button>
          </form>}
          {canSignIn && mode !== "account" && <p className="subtle">Signing in opens a separate account. Local entries stay in this browser.</p>}
        </section>
        <section className="panel">
          <h2>Data</h2>
          <p className="subtle">{data.expenses.length} {data.expenses.length === 1 ? "expense" : "expenses"} · {data.goals.length} {data.goals.length === 1 ? "goal" : "goals"}</p>
          <div className="actions">
            <ExportButton rows={data.expenses}/>
            {mode !== "account" && <button className="text-link destructive" disabled={busy} onClick={() => setConfirm(true)}>
              {isDemo ? "Reset demo" : "Clear local data"}
            </button>}
          </div>
        </section>
      </div>
      <CoachKeySettings/>
    </div>
    {mode !== "account" && confirm && <Confirm title={isDemo ? "Reset demo?" : "Clear this browser’s ledger?"}
      action={isDemo ? "Reset demo" : "Clear local data"} close={() => setConfirm(false)} busy={busy}
      description={isDemo ? "Only changes to this tab’s sample records will be removed." : "All local expenses, goals and the budget will be deleted. This can’t be undone."}
      confirm={async () => { clear(); setConfirm(false) }} />}
  </>
}
