"use client"

import { Download } from "lucide-react"
import { dayKey } from "@/lib/calendar"
import { expenseCSV } from "@/lib/transactions"
import { type Expense } from "@/lib/ledger"
import { useLedger } from "./Workspace"

export function ExportButton({ rows }: { rows: Expense[] }) {
  const { data, today } = useLedger()
  function download() {
    const file = new Blob([expenseCSV(rows, data.settings.currency)], { type: "text/csv;charset=utf-8" })
    const link = document.createElement("a")
    link.href = URL.createObjectURL(file)
    link.download = "expenses-" + dayKey(today) + ".csv"
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(link.href), 1000)
  }
  return <button type="button" onClick={download} className="btn secondary" disabled={!rows.length}>
    <Download size={16}/> Export CSV
  </button>
}
