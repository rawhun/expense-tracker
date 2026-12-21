import { test, expect } from "@playwright/test"
import { randomUUID } from "node:crypto"

test("signed-out mobile navigation aligns the login link with the settings icon", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 })
  await page.goto("/")
  const login = page.getByRole("link", { name: "Sign in" })
  await expect(login).toBeInViewport()
  await expect(login).toHaveCSS("align-items", "center")
  const positions = await login.evaluate(el => {
    const link = el.getBoundingClientRect()
    const text = new Range()
    text.selectNodeContents(el)
    const box = text.getBoundingClientRect()
    return Math.abs((link.top + link.bottom - box.top - box.bottom) / 2)
  })
  expect(positions).toBeLessThan(3)
  await login.click()
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible()
})

test("local Supabase fixture covers session ownership, retries, goals and sign-out", async ({ page }) => {
  const dialog = page.getByRole("dialog")
  const account = async () => {
    const response = await page.request.get("/api/ledger")
    expect(response.status()).toBe(200)
    expect(response.headers()["cache-control"]).toContain("no-store")
    return response.json()
  }

  await page.goto("/login")
  await page.getByLabel("Email", { exact: true }).fill("tester@example.test")
  await page.getByLabel("Password", { exact: true }).fill("fixture-only")
  await page.getByRole("button", { name: "Sign in" }).click()
  await expect(page.getByText("Record your first purchase")).toBeVisible()
  const { userId } = await account()
  const change = { type: "budget", budget: { category: null, limit: 100000 } }
  const sameOrigin = { Origin: "http://127.0.0.1:3848" }
  const mismatch = await page.request.post("/api/ledger", { headers: sameOrigin, data: { userId: randomUUID(), change } })
  expect(mismatch.status()).toBe(401)
  expect((await account()).ledger.budget).toBeNull()

  await page.getByRole("button", { name: "Set budget" }).click()
  await dialog.getByLabel("Monthly limit (INR)").fill("1000")
  await dialog.getByRole("button", { name: "Save budget" }).click()
  await expect(page.locator(".budget-value")).toContainText("₹1,000")
  expect((await account()).ledger.budget.limit).toBe(100000)

  // Simulate losing the reply after the database has committed a split.
  await page.route("**/api/ledger", async route => {
    const response = await route.fetch()
    expect(response.status()).toBe(200)
    await route.abort("connectionfailed")
  }, { times: 1 })
  await page.getByLabel("Quick expense").fill("Tea 25, metro 55")
  await page.getByRole("button", { name: "Review expense" }).click()
  const save = dialog.getByRole("button", { name: "Save 2 items" })
  await save.click()
  await expect(dialog.getByRole("alert")).toContainText("confirm")
  expect((await account()).ledger.expenses).toHaveLength(2)
  await save.click()
  await expect(dialog.getByRole("alert")).toContainText("Retry account sync")
  expect((await account()).ledger.expenses).toHaveLength(2)
  await page.reload()
  await expect(page.locator(".total-value")).toHaveText("₹80")
  await page.getByRole("button", { name: /^Edit Tea,/ }).click()
  await dialog.getByLabel("Amount (INR)").fill("25.50")
  await dialog.getByRole("button", { name: "Save changes" }).click()
  await expect(page.locator(".total-value")).toHaveText("₹80.50")
  await page.reload()
  await expect(page.locator(".total-value")).toHaveText("₹80.50")
  await page.getByRole("button", { name: /^Edit Metro,/ }).click()
  await dialog.getByRole("button", { name: "Delete" }).click()
  await dialog.getByRole("button", { name: "Delete" }).click()
  await expect(page.locator(".total-value")).toHaveText("₹25.50")

  await page.goto("/goals")
  await page.getByRole("button", { name: "New goal" }).click()
  await dialog.getByLabel("Goal name").fill("Trip")
  await dialog.getByLabel("Target (INR)").fill("1000")
  await dialog.getByRole("button", { name: "Create goal" }).click()
  await page.getByRole("button", { name: "Record savings" }).click()
  await dialog.getByLabel("Amount to add (INR)").fill("300")
  await dialog.getByRole("button", { name: "Record savings" }).click()
  await expect(page.getByText("30%", { exact: true })).toBeVisible()
  const { ledger } = await account()
  expect(ledger.goals[0].saved).toBe(30000)
  const stale = await page.request.post("/api/ledger", { headers: sameOrigin, data: {
    userId, expected: { ...ledger.goals[0], saved: 0 },
    change: { type: "editGoal", goal: { ...ledger.goals[0], saved: 10000 }, previous: 0 },
  } })
  expect(stale.status()).toBe(409)
  expect((await account()).ledger.goals[0].saved).toBe(30000)

  await page.goto("/settings")
  await page.getByLabel("Name", { exact: true }).fill("Example")
  await expect(page.getByLabel("Display currency")).toBeDisabled()
  await page.getByRole("button", { name: "Save preferences" }).click()
  await expect(page.getByText("Preferences saved")).toBeVisible()
  await page.goto("/")
  await expect(page.locator(".total-value")).toHaveText("₹25.50")
  await page.goto("/settings")
  await page.getByRole("button", { name: "Sign out" }).click()
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible()
  expect((await page.request.get("/api/ledger")).status()).toBe(401)
})
