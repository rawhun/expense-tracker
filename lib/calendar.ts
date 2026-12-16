// Expense timestamps are instants. All reporting boundaries use the viewer's
// local calendar. Goal deadlines are dates and must never shift with timezone.
export function dayKey(date: Date) {
  const two = (n: number) => String(n).padStart(2, "0")
  return [date.getFullYear(), two(date.getMonth() + 1), two(date.getDate())].join("-")
}

export function localDay(key: string) {
  return new Date(key + "T12:00:00")
}

export function shiftDay(date: Date, count: number) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + count, 12)
}

export function shiftMonth(date: Date, count: number) {
  return new Date(date.getFullYear(), date.getMonth() + count, 1, 12)
}

export function daysInMonth(date: Date) {
  return new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate()
}

export function daysApart(a: Date, b: Date) {
  const dayIndex = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())
  return (dayIndex(b) - dayIndex(a)) / 86400000
}

export function displayDate(date: Date, options: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" }) {
  return date.toLocaleDateString("en-GB", options)
}

export function dayLabel(key: string, now: Date) {
  if (dayKey(now) === key) return "Today"
  if (dayKey(shiftDay(now, -1)) === key) return "Yesterday"
  const day = localDay(key)
  return displayDate(day, { day: "numeric", month: "short", year: day.getFullYear() === now.getFullYear() ? undefined : "numeric" })
}

export function expenseInstant(key: string, now: Date, original?: string) {
  if (original && dayKey(new Date(original)) === key) return original
  return (dayKey(now) === key ? now : localDay(key)).toISOString()
}

export type Period = "day" | "week" | "month"

export function periodBounds(anchor: Date, period: Period) {
  const start = period === "month" ? shiftMonth(anchor, 0)
    : period === "week" ? shiftDay(anchor, -((anchor.getDay() + 6) % 7)) : shiftDay(anchor, 0)
  const end = period === "month" ? shiftMonth(anchor, 1) : shiftDay(start, period === "week" ? 7 : 1)
  return { start, end }
}

export function adjacentPeriod(anchor: Date, period: Period, delta: number) {
  return period === "month" ? shiftMonth(anchor, delta) : shiftDay(anchor, delta * (period === "week" ? 7 : 1))
}
