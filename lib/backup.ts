import { z } from "zod"
import { ledgerSchema, type Ledger, type Mode } from "./ledger"

export const backupLimit = 15 * 1024 * 1024
const format = "habitcoach.ledger"
const backupSchema = z.strictObject({
  format: z.literal(format),
  version: z.literal(1),
  exportedAt: z.iso.datetime(),
  source: z.enum(["local", "account", "demo"]),
  ledger: ledgerSchema,
})
export type Backup = z.infer<typeof backupSchema>

export function createBackup(ledger: Ledger, mode: Mode, date = new Date()): Backup {
  return backupSchema.parse({ format, version: 1, exportedAt: date.toISOString(), source: mode, ledger })
}

export function parseBackup(raw: string) {
  if (raw.length > backupLimit) throw new Error("This backup is too large. Maximum size is 15 MB.")
  let data: unknown
  try { data = JSON.parse(raw) } catch { throw new Error("This is not a valid HabitCoach JSON backup.") }
  const parsed = backupSchema.safeParse(data)
  if (!parsed.success) throw new Error("This backup is invalid or uses an unsupported version.")
  const backup = parsed.data
  if (backup.source === "demo") throw new Error("Sample ledgers cannot be restored into a personal ledger.")
  const { expenses, goals } = backup.ledger
  if (new Set(expenses.map(e => e.id)).size !== expenses.length ||
    new Set(goals.map(g => g.id)).size !== goals.length) throw new Error("The backup contains repeated record IDs.")
  // Exported ledgers always contain integer minor units, never converted floats.
  return backup
}
