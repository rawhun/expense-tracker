"use client"

import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { looksLikeAlert, parsePayment } from "@/lib/payments"
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react"
import { toast } from "sonner"
import { canSignIn } from "@/lib/supabase/config"
import { type Change, type Expense, type Mode } from "@/lib/ledger"
import { clearBrowser, loadWorkspace, modeKey, readBrowser, storageKey, storeChange, type Workspace } from "@/lib/storage"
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
  change: (input: Change) => Promise<void>
  switchMode: (mode: BrowserMode, stay?: boolean) => void
  refresh: () => Promise<void>
  reviewText: (text: string) => void
  incoming: ReturnType<typeof parsePayment> | null
  setIncoming: (incoming: ReturnType<typeof parsePayment> | null) => void
  clear: () => void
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
    setFailure("")
    try {
      const force = sessionStorage.getItem("habitcoach.signedIn") === "yes"
      const result = await loadWorkspace(canSignIn, force)
      if (result.mode === "account") sessionStorage.setItem("habitcoach.signedIn", "yes")
      setWorkspace(result)
    } catch (error) {
      setFailure(error instanceof Error && !(error instanceof DOMException) && !(error instanceof TypeError)
        ? error.message : "Could not open the ledger. Check your connection and browser storage settings.")
    }
  }, [])

  useEffect(() => {
    void load()
    const refreshDate = () => setToday(new Date())
    const timer = window.setInterval(refreshDate, 60_000)
    window.addEventListener("focus", refreshDate)
    return () => {
      clearInterval(timer)
      window.removeEventListener("focus", refreshDate)
    }
  }, [load])

  useEffect(() => {
    function sync(e: StorageEvent) {
      if (e.key === storageKey("local") && workspace?.mode === "local" && !writing.current) {
        try {
          setWorkspace({ mode: "local", data: readBrowser("local", new Date()) })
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
  }, [workspace?.mode])

  function switchMode(mode: BrowserMode, stay = false) {
    if (writing.current || workspace?.mode === "account") return
    try {
      const data = readBrowser(mode, new Date())
      localStorage.setItem(modeKey, mode)
      sessionStorage.removeItem("habitcoach.signedIn")
      setWorkspace({ data, mode })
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
  if (!workspace) return <main className="status-page" role="status">Opening your ledger…</main>

  async function change(input: Change) {
    if (writing.current || !workspace) throw new Error("Another change is still saving.")
    writing.current = true
    setBusy(true)
    try {
      const data = await storeChange(workspace, input)
      setWorkspace({ ...workspace, data })
    } catch (e) {
      if (e instanceof DOMException) throw new Error("Browser storage is unavailable or full. Nothing was saved.")
      if (e instanceof TypeError) throw new Error("Could not confirm the save. Check your connection before retrying.")
      throw e
    } finally {
      writing.current = false
      setBusy(false)
    }
  }

  function clear() {
    if (!workspace || workspace.mode === "account" || writing.current) return
    try {
      setWorkspace({ ...workspace, data: clearBrowser(workspace.mode, new Date()) })
      toast.success(workspace.mode === "demo" ? "Sample data reset" : "Browser records cleared")
    } catch {
      toast.error("Could not update browser storage.")
    }
  }

  return (
    <LedgerContext.Provider value={{ ...workspace, today, busy, change, open, switchMode, clear, reviewText, incoming, setIncoming, refresh: load }}>
      <a className="skip" href="#main">Skip to content</a>
      <Navigation />
      <CoachKeyProvider key={workspace.userId || workspace.mode}>
        <main id="main" className="page">{children}</main>
      </CoachKeyProvider>
      {editor?.type === "expense" && <ExpenseEditor {...editor} close={() => open(null)} />}
      {editor?.type === "budget" && <BudgetEditor category={editor.category} close={() => open(null)} />}
    </LedgerContext.Provider>
  )
}
