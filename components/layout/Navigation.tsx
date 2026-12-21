"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { ChartNoAxesCombined, ChevronRight, CloudCheck, CloudOff, LoaderCircle, MessageCircle, PiggyBank, ReceiptText, Settings, Wallet } from "lucide-react"
import { useLedger } from "@/components/Workspace"
import { Brand } from "@/components/Brand"
import { canSignIn } from "@/lib/supabase/config"

const pages = [
  { label: "Overview", href: "/dashboard", Icon: Wallet },
  { label: "Expenses", href: "/expenses", Icon: ReceiptText },
  { label: "Goals", href: "/goals", Icon: PiggyBank },
  { label: "Review", href: "/review", Icon: ChartNoAxesCombined },
  { label: "Coach", href: "/coach", Icon: MessageCircle },
]

export function Navigation() {
  const path = usePathname()
  const { mode, data, switchMode, busy, syncing, syncIssue } = useLedger()
  return (
    <header className="masthead">
      <div className="frame nav-frame">
        <Brand />
        <nav aria-label="Main" className="main-nav">
          {pages.map(({ label, href, Icon }) => (
            <Link key={href} href={href} aria-current={(path === href || (path === "/payments" && href === "/expenses") ||
              (path === "/" && href === "/dashboard")) ? "page" : undefined}>
              <Icon size={20} aria-hidden="true" />{label}
            </Link>
          ))}
        </nav>
        <div className="identity">
          {mode === "demo" && <>
            <Link href="/settings" className="mode" aria-label="Demo settings">Demo</Link>
            <button disabled={busy} aria-label="Use my own data" className="text-link start-local" onClick={() => switchMode("local", path === "/payments")}>
              <span>Use my own data</span><ChevronRight size={15} />
            </button>
          </>}
          {mode === "local" && <Link className="mode" href="/settings">On this device</Link>}
          {mode === "account" && <Link href="/settings" className="sync-pill" aria-label={syncing ? "Syncing account" : syncIssue ? "Account sync unavailable" : "Account connected"}>
            {syncing ? <LoaderCircle className="animate-spin" size={15}/> : syncIssue ? <CloudOff size={16}/> : <CloudCheck size={17}/>}
            <span>{syncing ? "Syncing" : syncIssue ? "Sync issue" : "Synced"}</span>
          </Link>}
          {mode !== "account" && canSignIn && <Link href="/login" className="nav-login">Sign in</Link>}
          <Link href="/settings" aria-current={path === "/settings" ? "page" : undefined} aria-label="Account and settings" className="account">
            {mode === "account" && data.settings.name ? data.settings.name[0].toUpperCase() : <Settings size={18}/>}
          </Link>
        </div>
      </div>
    </header>
  )
}
