"use client"

import { useId, type CSSProperties } from "react"
import { Check } from "lucide-react"

export const ringPalette = [
  { from: "#d52438", to: "#ff6559", track: "#4e232c", color: "#ff695d" },
  { from: "#e58d57", to: "#ffd4a3", track: "#48322e", color: "#ffc18e" },
  { from: "#5386b3", to: "#9cdffa", track: "#233c50", color: "#8dcdef" },
]

export type Ring = { label: string; percent: number; tone: number }

export function Rings({ items, center, animated = true }: {
  items: Ring[]
  center?: "value" | "check"
  animated?: boolean
}) {
  const uid = useId().replaceAll(":", "")
  const width = items.length === 1 ? 18 : 15.4
  const rings = items.slice(0, 3).map((item, i) => ({
    ...item,
    percent: Math.min(Math.max(item.percent, 0), 100),
    radius: 88 - i * 20,
    palette: ringPalette[item.tone % ringPalette.length],
    id: uid + "-" + i,
  }))
  return <div className={"rings" + (animated ? " sweep" : "")}
    role="img" aria-label={rings.map(r => r.label + " " + Math.floor(r.percent) + "%").join(", ")}>
    <svg viewBox="0 0 200 200" aria-hidden="true" fill="none">
      {rings.map(r => (
        <defs key={r.id}>
          <linearGradient id={r.id} x1="0" y1=".2" x2=".7" y2=".9">
            <stop stopColor={r.palette.to} />
            <stop offset="1" stopColor={r.palette.from} />
          </linearGradient>
        </defs>
      ))}
      {rings.map((r, i) => (
        <g key={r.id} style={{ "--delay": i * 110 + "ms" } as CSSProperties}>
          <circle cx="100" cy="100" r={r.radius} stroke={r.palette.track} strokeWidth={width} />
          {r.percent > 0 && <circle className="arc" cx="100" cy="100" r={r.radius}
            pathLength="100" stroke={"url(#" + r.id + ")"} strokeWidth={width}
            strokeDasharray="100" strokeDashoffset={100 - r.percent}
            strokeLinecap="round" transform="rotate(-90 100 100)"/>}
          {r.percent > 5 && <g transform={"translate(100 " + (100 - r.radius) + ")"}>
            <path d="M-4 0H4M1 -3L4 0L1 3" stroke="#10171f" strokeWidth="1.9"
              strokeLinecap="round" strokeLinejoin="round" />
          </g>}
        </g>
      ))}
    </svg>
    {center === "check" && <Check size="40%" strokeWidth={2.2} aria-hidden="true"/>}
    {center === "value" && rings.length === 1 && <b aria-hidden="true">{Math.floor(rings[0].percent)}%</b>}
  </div>
}
