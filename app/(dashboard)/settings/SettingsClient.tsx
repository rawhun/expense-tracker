"use client"

import Link from "next/link"
import { useTheme } from "next-themes"
import { useRef, useState } from "react"
import { Download, FileUp, ShieldCheck } from "lucide-react"
import { toast } from "sonner"
import { logout } from "@/app/(auth)/actions"
import { useLedger } from "@/components/Workspace"
import { ExportButton } from "@/components/ExportButton"
import { CoachKeySettings, useCoachKey } from "@/components/CoachKey"
import { Confirm, FormError, useSubmit } from "@/components/ui/modal"
import { currencies, hasFinancialRecords, type Currency } from "@/lib/ledger"
import { backupLimit, createBackup, parseBackup, type Backup } from "@/lib/backup"
import { dayKey, displayDate } from "@/lib/calendar"
import { canSignIn } from "@/lib/supabase/config"

export default function SettingsClient() {
  const { data, mode, busy, email, switchMode, change, clear, restore, today, refresh, syncing, syncIssue } = useLedger()
  const { theme, setTheme } = useTheme()
  const { disconnect } = useCoachKey()
  const [name, setName] = useState(data.settings.name)
  const [currency, setCurrency] = useState(data.settings.currency)
  const [confirm, setConfirm] = useState(false)
  const [pendingBackup, setPendingBackup] = useState<Backup | null>(null)
  const [backupError, setBackupError] = useState("")
  const fileRef = useRef<HTMLInputElement>(null)
  const { error, run } = useSubmit()
  const currencyLocked = hasFinancialRecords(data)
  const changed = (!currencyLocked && currency !== data.settings.currency) || name.trim() !== data.settings.name
  const isDemo = mode === "demo"
  function backup() {
    try {
      const content = JSON.stringify(createBackup(data, mode), null, 2)
      const file = new Blob([content], { type: "application/json" })
      const url = URL.createObjectURL(file)
      const link = document.createElement("a")
      link.href = url
      link.download = "habitcoach-backup-" + dayKey(today) + ".json"
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      setBackupError("")
    } catch { setBackupError("Could not create the backup. Try again.") }
  }
  async function readBackup(file: File) {
    setBackupError("")
    setPendingBackup(null)
    try {
      if (file.size > backupLimit) throw new Error("Maximum backup size is 15 MB.")
      setPendingBackup(parseBackup(await file.text()))
    } catch (error) {
      setBackupError(error instanceof Error ? error.message : "Could not open this backup.")
    }
  }
  return <>
    <header className="page-heading"><h1>Settings</h1></header>
    <div className="settings-grid">
      <div className="review-column">
      <section className="panel">
        <h2>Preferences</h2>
        <form className="form-stack" onSubmit={e => {
          e.preventDefault()
          void run(async () => {
            await change({ type: "settings", settings: { name: name.trim(), currency: currencyLocked ? data.settings.currency : currency } })
            setName(name.trim())
            toast.success("Preferences saved")
          })
        }}>
          <label className="field">Name
            <input value={name} maxLength={80} onChange={e => setName(e.target.value)} autoComplete="given-name"/>
          </label>
          <label className="field">Display currency
            <select value={currencyLocked ? data.settings.currency : currency} disabled={currencyLocked} onChange={e => setCurrency(e.target.value as Currency)}>
              {currencies.map(c => <option key={c} value={c}>{new Intl.DisplayNames("en", { type: "currency" }).of(c)} ({c})</option>)}
            </select>
          </label>
          <p className="subtle">{currencyLocked ? "Currency is locked while you have expenses, goals or a budget. This prevents past amounts from being relabelled." : "Choose the currency for your ledger before adding records. No exchange rates or conversions are applied."}</p>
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
          </div> : <>
            <p className="small sync-setting"><ShieldCheck size={17}/>{syncing ? "Checking account…" : syncIssue ? "Sync needs attention" : "Account connected"}</p>
            <button type="button" className="btn secondary" disabled={busy} onClick={refresh}>Refresh account</button>
            <div className="actions">
              <Link href="/forgot-password" className="text-link">Reset password</Link>
              <form action={logout} onSubmit={() => { disconnect(); sessionStorage.removeItem("habitcoach.signedIn") }}>
                <button type="submit" className="btn secondary" disabled={busy}>Sign out</button>
              </form>
            </div>
          </>}
          {canSignIn && mode !== "account" && <p className="subtle">Signing in opens a separate account. Local entries stay in this browser.</p>}
        </section>
        <section className="panel">
          <h2>Data</h2>
          <p className="subtle">{data.expenses.length} {data.expenses.length === 1 ? "expense" : "expenses"} · {data.goals.length} {data.goals.length === 1 ? "goal" : "goals"}</p>
          <div className="actions">
            <ExportButton rows={data.expenses}/>
            {!isDemo && <button type="button" disabled={busy} className="btn secondary" onClick={backup}><Download size={16}/>Full backup</button>}
            {mode === "local" && !currencyLocked && <>
              <input ref={fileRef} type="file" accept=".json,application/json" hidden aria-label="Choose backup file"
                onChange={e => { const file = e.target.files?.[0]; if (file) void readBackup(file); e.target.value = "" }}/>
              <button type="button" className="btn secondary" disabled={busy} onClick={() => fileRef.current?.click()}><FileUp size={16}/>Restore backup</button>
            </>}
            {mode !== "account" && <button className="text-link destructive" disabled={busy} onClick={() => setConfirm(true)}>
              {isDemo ? "Reset demo" : "Clear local data"}
            </button>}
          </div>
          {!isDemo && <p className="small">Full backups include expenses, goals, budget and preferences. They are unencrypted files, so store them securely. You can restore one into an empty device ledger.</p>}
          <FormError error={backupError}/>
          <Link href="/privacy" className="text-link">Privacy and data handling</Link>
        </section>
      </div>
      <CoachKeySettings/>
    </div>
    {mode !== "account" && confirm && <Confirm title={isDemo ? "Reset demo?" : "Clear this browser’s ledger?"}
      action={isDemo ? "Reset demo" : "Clear local data"} close={() => setConfirm(false)} busy={busy}
      description={isDemo ? "Only changes to this tab’s sample records will be removed." : "All local expenses, goals and the budget will be deleted. This can’t be undone."}
      confirm={async () => { await clear(); setConfirm(false) }} />}
    {pendingBackup && <Confirm title="Restore backup?" action="Restore" destructive={false} busy={busy} close={() => setPendingBackup(null)}
      description={pendingBackup.ledger.expenses.length + " expenses, " + pendingBackup.ledger.goals.length + " goals and ledger preferences (" +
        pendingBackup.ledger.settings.currency + ") from " + displayDate(new Date(pendingBackup.exportedAt), { dateStyle: "medium" }) +
        ". The file will stay on this device. Existing preferences will be replaced; this requires an empty ledger."}
      confirm={async () => { await restore(pendingBackup); setPendingBackup(null); setName(pendingBackup.ledger.settings.name); setCurrency(pendingBackup.ledger.settings.currency) }}/>}
  </>
}
