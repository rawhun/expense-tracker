"use client"

import { Apple, BusFront, Car, ChevronRight, Clapperboard, Coffee, CreditCard, Fuel, GraduationCap, HeartPulse, House, Plane, ShoppingBag, ShoppingBasket, Utensils, Zap } from "lucide-react"
import { type Expense, money } from "@/lib/ledger"
import { dayKey, dayLabel } from "@/lib/calendar"
import { useLedger } from "./Workspace"

const groups = [
  { group: /grocer/i, icon: ShoppingBasket, tint: "sage" },
  { group: /food|dining|meal/i, icon: Utensils, tint: "peach" },
  { group: /transport|commute/i, icon: Car, tint: "blue" },
  { group: /shop/i, icon: ShoppingBag, tint: "lilac" },
  { group: /utilities|bill/i, icon: Zap, tint: "lemon" },
  { group: /health/i, icon: HeartPulse, tint: "peach" },
  { group: /travel/i, icon: Plane, tint: "blue" },
  { group: /rent|housing/i, icon: House, tint: "sage" },
  { group: /education/i, icon: GraduationCap, tint: "lilac" },
  { group: /entertainment/i, icon: Clapperboard, tint: "lemon" },
]

export function CategoryIcon({ category, label = "" }: { category: string; label?: string }) {
  const match = groups.find(g => g.group.test(category))
  const Icon = /coffee|blue tokai|cafe|chai|starbucks/i.test(label) ? Coffee :
    /metro|bus\b/i.test(label) ? BusFront : /petrol|diesel|fuel/i.test(label) ? Fuel :
      /fruit/i.test(label) ? Apple : match?.icon || CreditCard
  return <span className={"category-icon " + (match?.tint || "sage")}><Icon size={18} strokeWidth={1.8} aria-hidden="true" /></span>
}

export function ExpenseList({ rows, history = false }: { rows: Expense[]; history?: boolean }) {
  const { data, today, open } = useLedger()
  const { currency } = data.settings
  return <ul className={"rows" + (history ? " full-rows" : "")}>
    {rows.map(e => (
      <li key={e.id}>
        <button className="expense-row" onClick={() => open({ type: "expense", expense: e })}
          aria-label={"Edit " + e.label + ", " + money(e.amount, currency) + ", " + dayLabel(dayKey(new Date(e.date)), today)}>
          <CategoryIcon category={e.category} label={e.label}/>
          <span className="row-text">
            <strong>{e.label}</strong>
            <span>{e.category}{history && e.payment && " · " + e.payment}{history && e.recurring && " · Recurring"}{history && e.impulse && " · Unplanned"}</span>
            {history && e.note && <span>{e.note}</span>}
          </span>
          <span className="row-date">{dayLabel(dayKey(new Date(e.date)), today)}</span>
          <strong className="row-amount">{money(e.amount, currency)}</strong>
          <ChevronRight size={15} aria-hidden="true"/>
        </button>
      </li>
    ))}
  </ul>
}
