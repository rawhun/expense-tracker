import { adjacentPeriod, dayKey, daysApart, displayDate, periodBounds, shiftDay, shiftMonth, type Period } from "../calendar"
import { type Expense } from "../ledger"
import { normalize } from "./rank"

export type Window = { start: Date; until: Date; before: Date; previousEnd: Date; issue?: string }
const monthNames = "january february march april may june july august september october november december".split(" ")
export const monthOf = (term: string) => monthNames.findIndex(m => term === m || term === m.slice(0, 3))

export function labelRange(start: Date, until: Date) {
  const last = shiftDay(until, -1)
  const full = (d: Date) => displayDate(d, { day: "numeric", month: "short", year: "numeric" })
  if (dayKey(start) === dayKey(last)) return full(start)
  const left = start.getFullYear() === last.getFullYear() ? displayDate(start) : full(start)
  return left + " – " + full(last)
}

function previousWindow(start: Date, until: Date): Window {
  return { start, until, before: shiftDay(start, -daysApart(start, until)), previousEnd: start }
}

function calendarWindow(start: Date, today: Date, period: Period): Window {
  const end = adjacentPeriod(start, period, 1)
  const before = adjacentPeriod(start, period, -1)
  const current = dayKey(start) <= dayKey(today) && dayKey(today) < dayKey(end)
  const until = current ? shiftDay(today, 1) : end
  const previousEnd = current ? shiftDay(before, Math.min(daysApart(start, until), daysApart(before, start))) : start
  return { start, until, before, previousEnd }
}

export function parseWindow(input: string, today: Date, all: Expense[]): Window {
  const q = normalize(input).replace(/\b(\d{1,2})(st|nd|rd|th)\b/g, "$1")
  const tomorrow = shiftDay(today, 1)
  const invalid = (issue = "Try one day, a week, a named month or the last 30 days. I can’t resolve this date range.") =>
    ({ ...previousWindow(today, tomorrow), issue })
  if (/\b(next|tomorrow|years?|quarters?)\b/.test(q)) return invalid()
  const iso = input.match(/\b(\d{4})-(\d\d)-(\d\d)\b/g)
  const dateWindow = (year: number, month: number, day: number) => {
    const start = new Date(year, month, day, 12)
    return start.getFullYear() === year && start.getMonth() === month && start.getDate() === day &&
      dayKey(start) <= dayKey(today) ? calendarWindow(start, today, "day") : invalid("Choose a valid date through today.")
  }
  if (iso?.length === 1) {
    const [year, month, day] = iso[0].split("-").map(Number)
    return dateWindow(year, month - 1, day)
  }
  if (iso || /\d[/.]\d/.test(input) || /\b(between|since|until|through)\b/.test(q)) return invalid()
  if (/\b(all time|all history|ever|all records)\b/.test(q)) {
    const earliest = all.reduce((best, row) => Math.min(best, Date.parse(row.date)), today.getTime())
    return previousWindow(new Date(earliest), tomorrow)
  }
  const last = q.match(/\b(?:past|last|previous) (\d{1,3}) (days?|weeks?|months?)\b/)
  if (last) {
    const n = Number(last[1])
    if (!n || n > 365) return invalid()
    if (last[2].startsWith("month")) {
      const until = shiftMonth(today, 0)
      const start = shiftMonth(until, -n)
      return { start, until, before: shiftMonth(start, -n), previousEnd: start }
    }
    return previousWindow(shiftDay(tomorrow, -n * (last[2].startsWith("week") ? 7 : 1)), tomorrow)
  }
  const yesterday = /\byesterday\b/.test(q) && !/\btoday\b/.test(q)
  if (/\btoday\b/.test(q) || yesterday) return calendarWindow(shiftDay(today, yesterday ? -1 : 0), today, "day")

  const words = q.split(" ")
  const named = words.flatMap((word, index) => monthOf(word) < 0 || (word === "may" && index === 0 && words[1] === "i")
    ? [] : [{ index, month: monthOf(word) }])
  const years = words.filter(w => /^(?:19|20)\d\d$/.test(w))
  if (years.length > 1 || named.length > 2 || (!named.length && years.length)) return invalid()
  if (named.length) {
    const dates = named.map(({ index, month }) => {
      const day = [words[index - 1], words[index + 1]].find(s => /^\d{1,2}$/.test(s))
      const year = years.length ? Number(years[0]) : today.getFullYear() - Number(month > today.getMonth())
      if (day) return dateWindow(year, month, Number(day))
      return calendarWindow(new Date(year, month, 1, 12), today, "month")
    }).sort((a, b) => b.start.getTime() - a.start.getTime())
    const [latest, earlier] = dates
    if (dayKey(latest.start) > dayKey(today) || dates.some(d => d.issue)) return invalid("Choose a valid date through today.")
    if (!earlier) {
      if (words.filter(w => /^\d{1,2}$/.test(w)).length > 1) return invalid()
      return latest
    }
    if (!/\b(compare|comparison|vs|versus|difference|changed?)\b/.test(q)) return invalid()
    return { ...latest, before: earlier.start, previousEnd: earlier.until }
  }
  if (/\b\d+\b/.test(q) || /\b(weeks|months|days ago)\b/.test(q)) return invalid()
  const period: Period = /\b(week|weekly)\b/.test(q) ? "week" : "month"
  const relative = /\b(than|to|with|against|vs|versus) (?:the )?(last|previous) (week|month)\b/.test(q)
  const past = !relative && /\b(last|previous|past) (week|month)\b/.test(q) && !/\bthis (week|month)\b/.test(q)
  const start = periodBounds(today, period).start
  return calendarWindow(past ? adjacentPeriod(start, period, -1) : start, today, period)
}
