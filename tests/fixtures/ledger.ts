import { dayKey, shiftDay, shiftMonth } from "../../lib/calendar"
import { byDate, type Expense, type Ledger } from "../../lib/ledger"

// Test data for calculations and UI flows that require a populated ledger.
export function generatedLedger(now: Date): Ledger {
  const orders = [
    ["Blue Tokai", "Food & Drinks", 245, "UPI", "Cold brew"],
    ["Uber", "Transport", 318, "Credit card", ""],
    ["BigBasket", "Groceries", 1340, "UPI", "Weekly groceries"],
    ["Swiggy", "Food & Drinks", 460, "UPI", "Dinner"],
    ["Uniqlo", "Shopping", 1490, "Credit card", ""],
    ["Metro", "Transport", 80, "Cash", ""],
    ["Bookshop", "Shopping", 620, "UPI", ""],
    ["Blue Tokai", "Food & Drinks", 210, "UPI", ""],
    ["PVR Cinemas", "Entertainment", 680, "Debit card", ""],
    ["Uber", "Transport", 405, "UPI", ""],
    ["Fresh Market", "Groceries", 890, "Cash", ""],
    ["Third Wave Coffee", "Food & Drinks", 320, "UPI", ""],
    ["Airtel", "Utilities", 749, "Credit card", "Broadband"],
    ["Swiggy", "Food & Drinks", 580, "UPI", ""],
    ["Metro", "Transport", 160, "UPI", ""],
  ] as const
  const rows: Expense[] = []
  for (let i = 0; i < 105; i++) {
    const [label, category, amount, payment, note] = orders[i % orders.length]
    const days = Math.floor(i * 0.79)
    const date = shiftDay(now, -days)
    date.setHours(i % 2 ? 9 : 16, (i * 7) % 60)
    if (days === 0) date.setTime(now.getTime() - Math.min(i * 60000, now.getMinutes() * 60000))
    const adjusted = i < orders.length ? amount : Math.round(amount * (1 + ((i * 31) % 9 - 4) / 10))
    rows.push({
      id: crypto.randomUUID(), amount: adjusted * 100, label, category, date: date.toISOString(),
      payment, note, recurring: label === "Airtel", impulse: false,
    })
  }
  return {
    expenses: byDate(rows),
    settings: { name: "", currency: "INR" },
    budget: { limit: 32000_00, category: null },
    goals: [
      { id: crypto.randomUUID(), title: "Japan trip", target: 120000_00, saved: 72500_00, deadline: dayKey(shiftMonth(now, 7)) },
      { id: crypto.randomUUID(), title: "Emergency fund", target: 150000_00, saved: 49500_00, deadline: null },
      { id: crypto.randomUUID(), title: "New headphones", target: 12500_00, saved: 12500_00, deadline: dayKey(shiftDay(now, -9)) },
    ],
  }
}
