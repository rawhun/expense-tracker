import { test } from "node:test"
import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { looksLikeAlert, parsePayment, paymentFromFragment } from "../lib/payments"

test("only a completed outgoing amount, safe merchant, method and optional date survive", () => {
  const sample = "A/c XX4567 debited by Rs.1,23,456.78 at Blue Tokai on 02/12/2026 via UPI. Ref 182736459192. Avl Bal INR 98,700.12"
  assert.ok(looksLikeAlert(sample))
  const { payment } = parsePayment(sample)
  assert.ok(payment)
  assert.deepEqual({ ...payment, id: "" }, { id: "", currency: "INR", amount: 12345678, merchant: "Blue Tokai", date: "2026-12-02", method: "UPI" })
  assert.equal(parsePayment("Paid ₹350.50 to Blue Tokai via UPI. Ref 532341. Avl Bal ₹80").payment?.merchant, "Blue Tokai")
  assert.equal(parsePayment("Your credit card was charged USD 0.07 at Acme Cafe on 2026-02-01").payment?.amount, 7)
  assert.equal(parsePayment("Spent €10.00 at Café Noir").payment?.merchant, "Café Noir")
  assert.equal(parsePayment("Sent £69 to Bailey").payment?.currency, "GBP")
  assert.equal(parsePayment("Your debit card was charged ₹180 on 31-02-2025").payment?.date, undefined)
})

test("account, handle, phone and reference hints are not merchant names", () => {
  for (const name of ["7891234567", "XX2345", "user@bank", "A/c XX9012", "your bank", "Ref 2373", "mobile number", "http://phish.example", "<script>", "merchant@upi"]) {
    const { payment } = parsePayment("Paid INR 500 to " + name + " via UPI")
    assert.equal(payment?.merchant, "", name)
    assert.equal(payment?.amount, 50000)
  }
})

test("payment review sample messages are supported and keep missing merchant blank", () => {
  const { payment } = parsePayment("A/c XX2345 debited by INR 420.12 on 15/12/2026 to merchant@upi. Ref 938731284612. Available balance Rs. 8,765.40")
  assert.ok(payment)
  assert.deepEqual({ ...payment, id: "" }, { id: "", currency: "INR", amount: 42012, merchant: "", date: "2026-12-15", method: "UPI" })
  const samples = [
    ["Paid ₹350.50 to Blue Tokai via UPI. Ref 908123. Avl Bal ₹6,450.20", "INR", 35050, "Blue Tokai", "UPI"],
    ["Spent €12.80 at Café Noir using your debit card.", "EUR", 1280, "Café Noir", "Debit card"],
    ["Paid £15.50 to Northside Bakery with your credit card.", "GBP", 1550, "Northside Bakery", "Credit card"],
    ["Your card was charged $9.75 at Corner Coffee. Remaining balance $125.50.", "USD", 975, "Corner Coffee", "Card"],
  ] as const
  for (const [sample, currency, amount, merchant, method] of samples) {
    const { payment } = parsePayment(sample)
    assert.ok(payment, sample)
    assert.deepEqual({ ...payment, id: "" }, { id: "", currency, amount, merchant, method, date: undefined })
  }
})

test("skips secrets, failures, incoming amounts, unsupported and ambiguous messages", () => {
  for (const sample of [
    "OTP 123456 for payment of ₹400", "Paid Rs 10. PIN 1111", "Paid Rs 10. Your one-time passcode: 111111",
    "Payment of Rs 20 is pending", "Debited INR 20 but reversed", "You will be debited INR 400", "Payment of ₹420 failed",
    "Payment of ₹420 declined", "Request to pay INR 200", "Reversal of INR 100", "Not paid £5", "Received ₹200",
    "Rs. 420 credited to your account", "Paid ₹150 and paid ₹30", "Paid ₹150 or INR 300", "Avl Bal Rs 120.00",
    "Paid via UPI. Avl Bal ₹800", "Pending payment of ₹300", "Paid 300", "Paid ₹0", "Paid ₹3.999", "Paid ₹1,10",
    "Paid ₹10e2", "Paid -₹0", "Paid -₹500 to Cafe", "Paid ₹500- to Cafe", "Paid ₹-500 to Cafe",
    "Paid −₹500 to Cafe", "Paid (₹500) to Cafe", "Paid ₹500-CR to Cafe",
    "₹50 debited from your bank but not successful", "You have not successfully paid ₹20",
    "Your bank has not yet been debited INR 20",
    "Paid ₹500 to Cafe\u202e",
    "Paid ₹500 to Alice via UPI; balance INR 10; another ₹30",
    "Paid CAD $500 to Cafe", "Paid ₹500 CR to Cafe", "Paid ¥100 plus ₹20 at Cafe",
    "Paid INR 50e+3 at Cafe", "Paid ₹5 AUD 20 to Cafe",
    "Spent ₹200. CashBack ₹20", "Paid ₹100" + " ".repeat(2000),
  ]) assert.ok(parsePayment(sample).error, sample)
})

test("conflicting dates never choose one arbitrarily", () => {
  const { payment } = parsePayment("Paid INR 20 at Cafe on 01/12/2026. Date 2026-12-02")
  assert.equal(payment?.date, undefined)
  assert.equal(payment?.amount, 2000)
})

test("untrusted native handoffs reject repeated, unknown, unsafe or malformed values", () => {
  const id = randomUUID()
  const base = "#v=1&amount=35050&currency=INR&id=" + id
  assert.deepEqual(paymentFromFragment(base + "&merchant=Blue%20Tokai&method=UPI").payment,
    { id, amount: 35050, currency: "INR", merchant: "Blue Tokai", method: "UPI", date: undefined })
  for (const suffix of ["&amount=1", "&note=secret", "&merchant=user%40bank", "&method=other", "&date=2026-02-30", "&merchant=1234"]) {
    assert.ok(paymentFromFragment(base + suffix).error, suffix)
  }
  for (const value of ["", "hello", base.replace(id, "other"), base.replace("INR", "other"), base.replace("35050", "5e8"), base.replace("35050", "0"), base.replace("35050", "1234567890123")]) {
    assert.ok(paymentFromFragment(value).error)
  }
})
