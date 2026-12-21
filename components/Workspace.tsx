"use client"

import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { looksLikeAlert, parsePayment } from "@/lib/payments"
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react"
import { toast } from "sonner"
import { canSignIn } from "@/lib/supabase/config"
import { type Change, type Expense, type Goal, type Mode } from "@/lib/ledger"
import { type Backup } from "@/lib/backup"
import { clearBrowser, loadWorkspace, modeKey, readBrowser, restoreBrowser, storageKey, storeChange, WorkspaceLoadError, type Workspace } from "@/lib/storage"
import { LoaderCircle, RefreshCw, WifiOff } from "lucide-react"
import { Navigation } from "./layout/Navigation"
import { ExpenseEditor } from "./ExpenseEditor"
import { BudgetEditor } from "./BudgetEditor"
import { CoachKeyProvider } from "./CoachKey"

type BrowserMode = Exclude<Mode, "account">
type Editor = { type: "expense"; text?: string; expense?: Expense; day?: string; onSaved?: () => void } |
  { type: "budget"; category?: string } | null

type Context = Workspace & {
  today: Date
  busy: boolean
  change: (input: Change, expected?: Expense | Goal) => Promise<void>
  switchMode: (mode: BrowserMode, stay?: boolean) => void
  refresh: () => Promise<void>
  reviewText: (text: string) => void
  incoming: ReturnType<typeof parsePayment> | null
  setIncoming: (incoming: ReturnType<typeof parsePayment> | null) => void
  clear: () => Promise<void>
  restore: (backup: Backup) => Promise<void>
  syncing: boolean
  syncIssue: string
  open: (editor: Editor) => void
}

const LedgerContext = createContext<Context | null>(null)

export function useLedger() {
  const ctx = useContext(LedgerContext)
  if (!ctx) throw new Error("Ledger not loaded")
  return ctx
}

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const [workspace, setWorkspace] = useState<Workspace>()
  const current = useRef<Workspace | undefined>(undefined)
  const loading = useRef(false)
  const [syncing, setSyncing] = useState(false)
  const [syncIssue, setSyncIssue] = useState("")
  const accountBlocked = useRef(false)
  const commit = useCallback((value: Workspace | undefined) => {
    current.current = value
    setWorkspace(value)
  }, [])
  const [failure, setFailure] = useState("")
  const [today, setToday] = useState(() => new Date())
  const [busy, setBusy] = useState(false)
  const [editor, setEditor] = useState<Editor>(null)
  const [incoming, setIncoming] = useState<ReturnType<typeof parsePayment> | null>(null)
  const currentPath = usePathname()
  useEffect(() => {
    if (currentPath !== "/payments") setIncoming(null)
  }, [currentPath])
  const writing = useRef(false)
  const router = useRouter()
  function reviewText(raw: string) {
    setIncoming(parsePayment(raw))
    setEditor(null)
    router.push("/payments")
  }
  function open(next: Editor) {
    if (next?.type === "expense" && next.text && looksLikeAlert(next.text)) {
      reviewText(next.text)
    } else setEditor(next)
  }

  const load = useCallback(async () => {
    if (loading.current || writing.current) return
    loading.current = true
    setSyncing(true)
    setFailure("")
    try {
      const force = current.current?.mode === "account" || sessionStorage.getItem("habitcoach.signedIn") === "yes"
      const result = await loadWorkspace(canSignIn, force)
      if (result.mode === "account") sessionStorage.setItem("habitcoach.signedIn", "yes")
      if (current.current?.userId !== result.userId) setEditor(null)
      commit(result)
      setSyncIssue("")
      accountBlocked.current = false
    } catch (error) {
      const message = error instanceof Error && !(error instanceof DOMException) && !(error instanceof TypeError)
        ? error.message : "Could not open the ledger. Check your connection and browser storage settings."
      if (current.current?.mode === "account" && !(error instanceof WorkspaceLoadError && error.status === 401)) {
        accountBlocked.current = true
        setSyncIssue("Account sync is unavailable. Your last confirmed records are shown. Retry before making changes.")
      } else {
        commit(undefined)
        setFailure(message)
      }
    } finally {
      loading.current = false
      setSyncing(false)
    }
  }, [commit])

  useEffect(() => {
    void load()
    const refreshDate = () => {
      setToday(new Date())
      if (canSignIn && current.current?.mode === "account" && document.visibilityState === "visible") void load()
    }
    const timer = window.setInterval(refreshDate, 90_000)
    window.addEventListener("focus", refreshDate)
    document.addEventListener("visibilitychange", refreshDate)
    return () => {
      clearInterval(timer)
      window.removeEventListener("focus", refreshDate)
      document.removeEventListener("visibilitychange", refreshDate)
    }
  }, [load])

  useEffect(() => {
    function sync(e: StorageEvent) {
      if ((e.key === storageKey("local") || e.key === null) && current.current?.mode === "local" && !writing.current) {
        try {
          commit({ mode: "local", data: readBrowser("local", new Date()) })
        } catch {
          setFailure("The ledger in this browser changed. Reload before continuing.")
        }
      }
    }
    function shortcut(e: KeyboardEvent) {
      if (e.key.toLowerCase() !== "n" || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.repeat) return
      if (document.querySelector('[role="dialog"]') || (e.target instanceof HTMLElement &&
        e.target.closest("input, textarea, select, button, [contenteditable=true]"))) return
      e.preventDefault()
      setEditor({ type: "expense" })
    }
    window.addEventListener("storage", sync)
    window.addEventListener("keydown", shortcut)
    return () => {
      window.removeEventListener("storage", sync)
      window.removeEventListener("keydown", shortcut)
    }
  }, [commit])

  function switchMode(mode: BrowserMode, stay = false) {
    if (writing.current || loading.current || workspace?.mode === "account") return
    try {
      const data = readBrowser(mode, new Date())
      localStorage.setItem(modeKey, mode)
      sessionStorage.removeItem("habitcoach.signedIn")
      commit({ data, mode })
      setSyncIssue("")
      accountBlocked.current = false
      setFailure("")
      open(null)
      if (!stay) router.push("/")
    } catch {
      setFailure("Could not read browser storage. No saved records were replaced.")
    }
  }

  if (failure) return (
    <main className="status-page">
      <h1>Couldn’t open HabitCoach</h1>
      <p role="alert">{failure}</p>
      <div className="actions">
        <button className="btn secondary" onClick={load}>Retry</button>
        {canSignIn && <Link href="/login" className="btn">Sign in</Link>}
        {canSignIn && !workspace && <button className="text-link" onClick={() => switchMode("demo")}>View sample data</button>}
      </div>
    </main>
  )
  if (!workspace) return <main className="status-page" role="status"><LoaderCircle className="animate-spin" size={24}/>Opening your ledger…</main>

  async function change(input: Change, expected?: Expense | Goal) {
    if (writing.current || !workspace) throw new Error("Another change is still saving.")
    if (loading.current) throw new Error("Your ledger is syncing. Try again in a moment.")
    if (workspace.mode === "account" && accountBlocked.current) throw new Error("Retry account sync before making changes.")
    writing.current = true
    setBusy(true)
    try {
      const data = await storeChange(workspace, input, expected)
      commit({ ...workspace, data })
      setSyncIssue("")
    } catch (e) {
      if (e instanceof WorkspaceLoadError && e.status === 401) {
        commit(undefined)
        setFailure("Your session expired. Sign in again to continue.")
      }
      if (workspace.mode === "account" && ((e instanceof WorkspaceLoadError && e.status >= 500) || e instanceof TypeError || e instanceof DOMException)) {
        accountBlocked.current = true
        setSyncIssue("The last save could not be confirmed. Refresh the ledger before retrying to avoid duplicate entries.")
      }
      if (e instanceof DOMException && workspace.mode !== "account") throw new Error("Browser storage is unavailable or full. Nothing was saved.")
      if (e instanceof DOMException && workspace.mode === "account") throw new Error("Could not confirm the save. Refresh your ledger before retrying.")
      if (e instanceof TypeError) throw new Error(workspace.mode === "account"
        ? "Could not confirm the save. Close the editor and retry sync before making another change."
        : "Could not confirm the save. Check your connection before retrying.")
      throw e
    } finally {
      writing.current = false
      setBusy(false)
    }
  }

  async function clear() {
    if (!workspace || workspace.mode === "account" || writing.current || loading.current) throw new Error("Wait for the ledger to finish updating.")
    try {
      writing.current = true
      setBusy(true)
      commit({ ...workspace, data: await clearBrowser(workspace.mode, new Date()) })
      toast.success(workspace.mode === "demo" ? "Sample data reset" : "Browser records cleared")
    } catch {
      throw new Error("Could not update browser storage.")
    } finally {
      writing.current = false
      setBusy(false)
    }
  }

  async function restore(backup: Backup) {
    if (workspace?.mode !== "local" || writing.current || loading.current) throw new Error("Open your device ledger before restoring.")
    writing.current = true
    setBusy(true)
    try {
      commit({ ...workspace, data: await restoreBrowser(backup, new Date()) })
      toast.success("Backup restored on this device")
    } finally {
      writing.current = false
      setBusy(false)
    }
  }

  return (
    <LedgerContext.Provider value={{ ...workspace, today, busy: busy || syncing, syncing, syncIssue, change, open, switchMode, clear, restore, reviewText, incoming, setIncoming, refresh: load }}>
      <a className="skip" href="#main">Skip to content</a>
      <Navigation />
      <CoachKeyProvider key={workspace.userId || workspace.mode}>
        <main id="main" className="page">
          {syncIssue && <div role="status" className="sync-banner"><WifiOff size={18}/><p>{syncIssue}</p>
            <button className="btn secondary" disabled={syncing || busy} onClick={load}><RefreshCw size={14}/>{syncing ? "Checking…" : "Retry sync"}</button>
          </div>}
          {children}
        </main>
      </CoachKeyProvider>
      {editor?.type === "expense" && <ExpenseEditor {...editor} close={() => open(null)} />}
      {editor?.type === "budget" && <BudgetEditor category={editor.category} close={() => open(null)} />}
    </LedgerContext.Provider>
  )
}
