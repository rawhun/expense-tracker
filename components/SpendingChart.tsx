"use client"

import { useId, useState } from "react"
import { dailyTotals, inRange, type Report } from "@/lib/reports"
import { daysApart, displayDate } from "@/lib/calendar"
import { type Expense, money, type Currency } from "@/lib/ledger"

function gridStep(max: number) {
  const raw = Math.max(1, max / 4)
  const scale = 10 ** Math.floor(Math.log10(raw))
  return ([1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find(n => n * scale >= raw) || 10) * scale
}

export function SpendingChart({ month, expenses, currency }: {
  month: Report; expenses: Expense[]; currency: Currency
}) {
  const [hovered, setHovered] = useState<number | null>(null)
  const uid = useId()
  const points = dailyTotals(month.rows, month.start, month.elapsed)
  const lastMonth = inRange(expenses, month.previousStart, month.start)
  const before = lastMonth.length ? dailyTotals(lastMonth, month.previousStart, daysApart(month.previousStart, month.start)) : []
  const count = Math.max(month.length, before.length)
  const step = gridStep(Math.max(month.total, before.at(-1)?.cumulative || 0))
  const x = (i: number) => 600 * i / (count - 1)
  const y = (amount: number) => 160 - 160 * amount / (step * 4)
  const line = (data: typeof points) => data.map((p, i) => (i ? "L" : "M") + x(i) + " " + y(p.cumulative)).join(" ")
  const point = points.at(-1)!
  const ticks = [0, 4, 9, 14, 19, 24, count - 1]
  const index = hovered === null ? null : Math.min(hovered, count - 1)
  const active = index !== null ? points[index] : null
  const prior = index !== null ? before[index] : null
  const shortMoney = (value: number) => {
    if (value >= 100_000_000) return money(value / 1_000_000, currency) + "m"
    if (value >= 100_000) return money(value / 1000, currency) + "k"
    return money(Math.round(value), currency)
  }
  return <div className="chart">
    <div className="graph-space" role="img" aria-label={"Cumulative spending through " +
      displayDate(point.date) + " is " + money(point.cumulative, currency)}>
      <div className="axis-y" aria-hidden="true">
        {[4, 3, 2, 1, 0].map(t => <span key={t}>{shortMoney(t * step)}</span>)}
      </div>
      <div className="plot" onPointerLeave={() => setHovered(null)}
        onPointerMove={event => {
          const rect = event.currentTarget.getBoundingClientRect()
          setHovered(Math.round(Math.max(0, Math.min(1, (event.clientX - rect.x) / rect.width)) * (count - 1)))
        }}>
        <svg viewBox="0 0 600 160" preserveAspectRatio="none" className="plot-lines" aria-hidden="true">
          <defs>
            <linearGradient id={uid} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="var(--line)" stopOpacity=".17"/>
              <stop offset="100%" stopColor="var(--line)" stopOpacity=".01"/>
            </linearGradient>
          </defs>
          {[0, 40, 80, 120, 160].map(t => <line key={t} x1="0" x2="600" y1={t} y2={t}
            stroke="var(--border)" strokeDasharray={t === 160 ? "0" : "3 4"} vectorEffect="non-scaling-stroke" />)}
          {before.length > 0 && <path d={line(before)} fill="none" stroke="var(--comparison)" strokeWidth="2"
            strokeDasharray="5 6" strokeLinecap="round" vectorEffect="non-scaling-stroke" />}
          <path d={line(points) + "L" + x(points.length - 1) + " 160L0 160Z"} fill={"url(#" + uid + ")"}/>
          <path d={line(points)} fill="none" stroke="var(--line)" strokeWidth="2.8"
            strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke"/>
        </svg>
        <span className="plot-end" style={{ left: x(points.length - 1) / 6 + "%", top: y(point.cumulative) / 1.6 + "%" }}/>
        <div className="axis-x" aria-hidden="true">
          {ticks.map(t => <span key={t} style={{ left: x(t) / 6 + "%" }}>{t + 1}</span>)}
        </div>
        {index !== null && (active || prior) && <div className="hover-rule" style={{ left: x(index) / 6 + "%" }}>
          <div className={"graph-tooltip" + (index > count / 2 ? " to-left" : "")}>
            {active && <span>{displayDate(active.date)} <b>{money(active.cumulative, currency)}</b></span>}
            {prior && <span>{displayDate(prior.date)} <b>{money(prior.cumulative, currency)}</b></span>}
          </div>
        </div>}
      </div>
    </div>
    <div className="chart-legend">
      <span><i/>{displayDate(month.start, { month: "long" })}</span>
      {!!before.length && <span><i/>{displayDate(month.previousStart, { month: "long" })}</span>}
    </div>
  </div>
}
