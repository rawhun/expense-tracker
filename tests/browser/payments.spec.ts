import { expect, test, type Page } from "@playwright/test"
import { AxeBuilder } from "@axe-core/playwright"
import { randomUUID } from "node:crypto"
import type { Ledger } from "../../lib/ledger"

const raw = "A/c XX2345 debited by INR 420.12 on 15/12/2026 to merchant@upi. Ref 938731284612. Available balance Rs. 8,765.40"
const markers = ["XX2345", "merchant@upi", "938731284612", "8,765.40"]
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true })
const ledger = (page: Page): Promise<Ledger> => page.evaluate(() => JSON.parse(localStorage.getItem("habitcoach.local.v1")!))
const paste = async (page: Page, raw: string) => {
  await page.getByLabel("Paste one payment alert").fill(raw)
  await button(page, "Review payment").click()
}

test("dashboard alert with missing merchant is reviewed locally, not saved or sent automatically", async ({ page }) => {
  const requestsContainingRaw: string[] = []
  page.on("request", request => {
    const payload = request.url() + " " + (request.postData() || "")
    if (markers.some(marker => payload.includes(marker) || payload.includes(encodeURIComponent(marker)))) {
      requestsContainingRaw.push(request.method() + " " + request.url())
    }
  })
  await page.clock.setFixedTime(new Date("2026-12-15T11:00:00+05:30"))
  await page.goto("/")
  await expect(page.getByRole("link", { name: "On this device" })).toBeVisible()
  await page.getByLabel("Quick expense").fill(raw)
  await button(page, "Review expense").click()
  await expect(page).toHaveURL(/\/payments$/)
  await expect(page.getByRole("heading", { name: "Review payment" })).toBeVisible()
  await expect(page.getByLabel("Where did you pay?")).toHaveValue("")
  await expect(page.getByLabel("Amount (INR)")).toHaveValue("420.12")
  await expect(page.getByLabel("Paid with")).toHaveValue("UPI")
  await expect(page.getByLabel("Date", { exact: true })).toHaveValue("2026-12-15")
  await expect(button(page, "Save expense")).toBeDisabled()
  expect((await ledger(page)).expenses).toEqual([])

  await page.getByLabel("Where did you pay?").fill("merchant@upi")
  await expect(button(page, "Save expense")).toBeDisabled()
  await page.getByLabel("Where did you pay?").fill("Coffee shop")
  await page.getByRole("combobox", { name: "Category", exact: true }).selectOption("Food & Drinks")
  const accessibility = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()
  expect(accessibility.violations.map(v => [v.id, v.nodes.map(n => n.target)])).toEqual([])
  await button(page, "Save expense").click()
  await expect(page.getByText("₹420.12 recorded.", { exact: true })).toBeVisible()
  const expenses = (await ledger(page)).expenses
  expect(expenses).toHaveLength(1)
  expect(expenses[0]).toMatchObject({ label: "Coffee shop", amount: 42012, payment: "UPI", category: "Food & Drinks", note: "" })
  const stored = await page.evaluate(() => JSON.stringify([localStorage, sessionStorage, document.cookie]))
  for (const marker of markers) expect(stored).not.toContain(marker)

  await paste(page, raw)
  await page.getByLabel("Where did you pay?").fill("Coffee shop")
  await expect(page.getByRole("checkbox", { name: /A matching expense exists/ })).toBeVisible()
  await expect(button(page, "Save expense")).toBeDisabled()
  await button(page, "Discard").click()
  expect((await ledger(page)).expenses).toEqual(expenses)
  await page.reload()
  await expect(page.getByLabel("Paste one payment alert")).toHaveValue("")
  expect(requestsContainingRaw).toEqual([])
})

test("native fragment is scrubbed; identical IDs cannot be recorded twice", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-15T11:00:00+05:30"))
  const fragment = "#v=1&id=" + randomUUID() + "&amount=32925&currency=INR&merchant=Metro%20Ticket&method=UPI&date=2026-12-14"
  await page.goto("/payments" + fragment)
  await expect(page).toHaveURL(/\/payments$/)
  await expect(page.getByRole("heading", { name: "Review payment" })).toBeVisible()
  await expect(page.getByRole("link", { name: "On this device" })).toBeVisible()
  await expect(button(page, "Save expense")).toBeEnabled()
  await expect(page.getByLabel("Where did you pay?")).toHaveValue("Metro Ticket")
  await expect(page.getByLabel("Amount (INR)")).toHaveValue("329.25")
  await expect(page.getByLabel("Date", { exact: true })).toHaveValue("2026-12-14")
  expect((await ledger(page)).expenses).toEqual([])
  await button(page, "Save expense").click()
  await expect(page.getByText("₹329.25 recorded.", { exact: true })).toBeVisible()
  expect((await ledger(page)).expenses).toHaveLength(1)

  await page.goto("/payments" + fragment)
  await expect(page).toHaveURL(/\/payments$/)
  await expect(page.getByRole("heading", { name: "Already recorded" })).toBeVisible()
  expect((await ledger(page)).expenses).toHaveLength(1)
  await button(page, "Back to payment texts").click()

  await page.goto("/payments" + fragment + "&amount=2")
  await expect(page).toHaveURL(/\/payments$/)
  await expect(page.getByRole("main").getByRole("alert")).toContainText("draft link is invalid")
  // Use a fresh ID: wrong currencies are never silently converted into the ledger currency.
  await page.goto("/payments" + fragment.replace(/id=[^&]+/, "id=" + randomUUID()).replace("currency=INR", "currency=USD"))
  await expect(page.getByRole("heading", { name: "Different currency" })).toBeVisible()
  await expect(button(page, "Save expense")).toHaveCount(0)
  expect((await ledger(page)).expenses).toHaveLength(1)
})

test("security, incoming and failed payment messages cannot open a saveable draft", async ({ page }) => {
  await page.goto("/payments")
  await expect(page.getByLabel("Paste one payment alert")).toHaveValue("")
  await expect(button(page, "Try a sample")).toHaveCount(0)
  for (const [raw, error] of [
    ["OTP 943876: authorize payment of ₹30", "Security message skipped"],
    ["Debited ₹50 but payment failed", "Only completed outgoing"],
    ["Account credited with ₹350", "Only completed outgoing"],
    ["Paid -₹500 to Cafe", "Couldn’t identify"],
  ]) {
    await paste(page, raw)
    await expect(page.getByRole("main").getByRole("alert")).toContainText(error)
    await expect(page.getByLabel("Paste one payment alert")).toHaveValue("")
    await expect(page.getByLabel("Where did you pay?")).toHaveCount(0)
    await expect(button(page, "Save expense")).toHaveCount(0)
  }
  await page.goto("/coach")
  await page.getByLabel("Ask a question").fill("INR 640 debited from your card Ref 2381482")
  await button(page, "Search ledger").click()
  await expect(page).toHaveURL(/\/payments$/)
  await expect(page.getByLabel("Where did you pay?")).toHaveValue("")
  await expect(page.getByLabel("Amount (INR)")).toHaveValue("640.00")
  await expect(button(page, "Save expense")).toBeDisabled()
})
