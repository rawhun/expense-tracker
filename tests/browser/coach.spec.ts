import { expect, test, type Page } from "@playwright/test"
import { AxeBuilder } from "@axe-core/playwright"
import { dayKey, localDay } from "../../lib/calendar"
import { generatedLedger } from "../fixtures/ledger"

const token = "sk-" + "fake_".repeat(6)
const groq = "gsk_" + "fake".repeat(10)
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true })
const coach = (page: Page) => page.getByRole("navigation").getByRole("link", { name: "Coach" }).click()

async function setup(page: Page, withHistory = false) {
  await page.clock.setFixedTime(new Date("2026-12-15T11:00:00+05:30"))
  if (withHistory) {
    const ledger = generatedLedger(localDay("2026-12-15"))
    // Match the browser's calendar even when the Playwright runner is in another time zone.
    for (const row of ledger.expenses) row.date = dayKey(new Date(row.date)) + "T09:00:00+05:30"
    await page.addInitScript(data => {
      if (!localStorage.getItem("habitcoach.local.v1")) localStorage.setItem("habitcoach.local.v1", JSON.stringify(data))
    }, ledger)
  }
  await page.goto("/coach")
  await expect(page.getByRole("heading", { name: "Coach", exact: true })).toBeVisible()
}
async function ask(page: Page, question: string) {
  await page.getByLabel("Ask a question").fill(question)
  await button(page, "Search ledger").click()
}
async function key(page: Page, provider = "OpenAI") {
  await page.getByRole("link", { name: "Add API key" }).click()
  const field = page.getByLabel(provider + " API key", { exact: true })
  if (provider === "Groq") await page.getByRole("combobox", { name: "Provider" }).selectOption("groq")
  await expect(field).toBeInViewport()
  await expect(field).toHaveAttribute("type", "password")
  await field.fill("not-a-real-key")
  await button(page, "Use for this tab").click()
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Check the key format")
  await field.fill(provider === "OpenAI" ? token : groq)
  await button(page, "Use for this tab").click()
  await expect(page.getByText(provider + " key in memory")).toBeVisible()
  expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage, document.cookie, location.href, document.body.innerText]))).not.toContain(token)
  expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage, document.cookie, location.href, document.body.innerText]))).not.toContain(groq)
  await coach(page)
  await expect(page.getByRole("link", { name: provider + " key" })).toBeVisible()
}

test("local questions, transaction evidence, privacy and unsupported requests", async ({ page }) => {
  let calls = 0
  await page.route("**/api/coach", route => { calls++; return route.abort() })
  await setup(page, true)
  await button(page, "What changed this month?").click()
  await expect(page.locator(".exact-answer")).toContainText("₹10,814")
  const sources = page.locator(".source-toggle")
  await expect(sources).toHaveCount(5)
  await sources.first().click()
  await expect(page.locator(".source-detail .expense-row")).toHaveCount(5)
  await button(page, "Show more entries").click()
  await expect(page.locator(".source-detail .expense-row")).toHaveCount(15)
  await page.getByRole("button", { name: /Show all \d+ sources/ }).click()
  await expect(sources).toHaveCount(20)
  await button(page, "Show fewer").click()
  await ask(page, "What did I spend on taxis?")
  await expect(page.locator(".exact-answer")).toContainText("₹946")
  await sources.first().click()
  await expect(page.locator(".source-detail .expense-row")).toHaveCount(3)
  const report = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()
  expect(report.violations.map(v => [v.id, v.nodes.map(n => n.target)])).toEqual([])
  await ask(page, "Delete all expenses")
  await expect(page.locator(".exact-answer")).toContainText("read-only")
  await expect(sources).toHaveCount(0)
  await ask(page, "My key is " + token)
  await expect(page.getByRole("main").getByRole("alert")).toContainText("without account numbers")
  await expect(page.locator(".consent")).toHaveCount(0)
  await button(page, "Clear question").click()
  await expect(page.getByText("Questions to try")).toBeVisible()
  await ask(page, "What if I spent 20% less on food delivery towards Japan?")
  await expect(page.locator(".exact-answer")).toContainText("₹47,236.80")
  await expect(sources).toHaveCount(2)
  expect(calls).toBe(0)
})

test("BYOK requires explicit opt-in, previews just the evidence and opens valid citations", async ({ page }) => {
  let calls = 0
  await page.route("**/api/coach", async route => {
    calls++
    const req = route.request()
    expect(req.method()).toBe("POST")
    expect(req.headers().authorization).toBe("Bearer " + token)
    expect(req.headers().origin).toBe("http://127.0.0.1:3847")
    expect(req.headers().cookie).toBeUndefined()
    const body = req.postDataJSON()
    expect(body).toMatchObject({ provider: "openai", semantic: true, question: "What changed this month?" })
    expect(body.facts).toHaveLength(20)
    expect(JSON.stringify(body)).not.toContain(token)
    expect(JSON.stringify(body)).not.toMatch(/Cold brew|Weekly groceries|records|userId|settings|@|\b[0-9a-f]{8}-/i)
    const preview = await page.locator(".consent li").allInnerTexts()
    expect(preview).toEqual(body.facts.map((fact: { id: string; text: string }) => fact.id + " · " + fact.text))
    await route.fulfill({ json: {
      insight: "Spending came to ₹10,814.", nextStep: "Open the date range to inspect the entries.",
      method: "hybrid", citations: ["S1", "S2"],
    } })
  })
  await setup(page, true)
  await key(page)
  await button(page, "What changed this month?").click()
  await page.getByText("Preview what goes to OpenAI").click()
  await expect(page.locator(".consent li")).toHaveCount(20)
  expect(calls).toBe(0)
  await button(page, "Explain with OpenAI").click()
  await expect(page.locator(".explanation")).toContainText("Keyword + semantic search")
  expect(calls).toBe(1)
  await page.getByRole("link", { name: "S1", exact: true }).click()
  await expect(page.locator("#source-S1 .source-toggle")).toHaveAttribute("aria-expanded", "true")
  await page.reload()
  await expect(page.getByRole("link", { name: "Add API key" })).toBeVisible()
  expect(calls).toBe(1)
})

test("a failed Groq request preserves the result and forgetting the key keeps later questions local", async ({ page }) => {
  let calls = 0
  await page.route("**/api/coach", async route => {
    calls++
    const req = route.request()
    expect(req.headers().authorization).toBe("Bearer " + groq)
    expect(req.postDataJSON()).toMatchObject({ provider: "groq", semantic: false })
    await route.fulfill({ status: 429, json: { error: "Check the quota or try later." } })
  })
  await setup(page, true)
  await key(page, "Groq")
  await ask(page, "What is my daily average?")
  await button(page, "Explain with Groq").click()
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Check the quota")
  await expect(page.locator(".exact-answer")).toContainText("₹720.93")
  await page.getByRole("link", { name: "Manage key" }).click()
  await button(page, "Forget key").click()
  await expect(page.locator('input[type="password"]')).toHaveValue("")
  await coach(page)
  await expect(page.getByRole("link", { name: "Add API key" })).toBeVisible()
  await ask(page, "What did I spend?")
  await expect(page.locator(".exact-answer")).toContainText("₹10,814")
  await expect(page.locator(".consent")).toHaveCount(0)
  expect(calls).toBe(1)
})

test("custom provider uses the chosen model and origin, with real evidence only after consent", async ({ page }) => {
  const endpoint = "https://mock-provider.example/v1/chat/completions"
  const secret = "fake-custom-token-that-is-not-real"
  const question = "What changed this month?"
  let calls = 0
  let serverCalls = 0
  await page.route("**/api/coach", route => { serverCalls++; return route.abort() })
  await page.route("https://mock-provider.example/**", async route => {
    const request = route.request()
    const cors = {
      "access-control-allow-origin": "http://127.0.0.1:3847",
      "access-control-allow-methods": "POST, OPTIONS",
      "access-control-allow-headers": "authorization,content-type",
    }
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors })
    calls++
    expect(request.url()).toBe(endpoint)
    expect(request.method()).toBe("POST")
    expect(request.headers().authorization).toBe("Bearer " + secret)
    expect(request.headers().referer).toBeUndefined()
    expect(request.headers().cookie).toBeUndefined()
    const body = request.postDataJSON()
    expect(body.model).toBe("local/reasoner:7b")
    expect(JSON.stringify(body)).not.toContain(secret)
    const prompt = JSON.parse(body.messages.find((message: { role: string }) => message.role === "user").content)
    if (calls === 1) {
      expect(prompt.question).toBe("What did I spend?")
      expect(prompt.evidence).toEqual([{ id: "S1", kind: "period", text: "Fictional example: ₹100 spent on groceries." }])
    } else {
      expect(prompt.question).toBe(question)
      expect(prompt.evidence).toHaveLength(6)
      const preview = await page.locator(".consent li").allInnerTexts()
      expect(preview).toEqual(prompt.evidence.map((f: { id: string; text: string }) => f.id + " · " + f.text))
    }
    const citation = prompt.evidence[0].id
    const content = JSON.stringify({ insight: "Review your spending totals.", nextStep: "", citations: [citation] })
    await route.fulfill({ headers: cors, json: { choices: [{ message: { content } }] } })
  })

  await setup(page, true)
  await page.getByRole("link", { name: "Add API key" }).click()
  await page.getByRole("combobox", { name: "Provider", exact: true }).selectOption("custom")
  await page.getByLabel("API URL", { exact: true }).fill("https://mock-provider.example/v1")
  await page.getByLabel("Model name", { exact: true }).fill("local/reasoner:7b")
  await page.getByLabel("Custom API key", { exact: true }).fill(secret)
  await button(page, "Test connection").click()
  await expect(page.getByText("Connected. The model returned a valid source reference.")).toBeVisible()
  expect(calls).toBe(1)
  await button(page, "Use for this tab").click()
  await expect(page.getByText("Custom key in memory")).toBeVisible()
  expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage, document.cookie, location.href, document.body.innerText]))).not.toContain(secret)
  await coach(page)
  await button(page, question).click()
  await page.getByText("Preview what goes to custom model").click()
  await expect(page.locator(".consent li")).toHaveCount(6)
  expect(calls).toBe(1)
  await button(page, "Explain with custom model").click()
  await expect(page.locator(".explanation")).toContainText("Review your spending totals.")
  expect(calls).toBe(2)
  expect(serverCalls).toBe(0)
  await page.reload()
  await expect(page.getByRole("link", { name: "Add API key" })).toBeVisible()
})

test("real Coach route accepts the current origin and rejects other sites without calling a provider", async ({ page }) => {
  await setup(page)
  const status = await page.evaluate(async () => {
    const response = await fetch("/api/coach", {
      method: "POST", mode: "same-origin", credentials: "omit", referrerPolicy: "origin",
      headers: { "Content-Type": "application/json" }, body: "{}",
    })
    return response.status
  })
  expect(status).toBe(401)
  const crossOrigin = await page.request.post("/api/coach", {
    headers: { origin: "https://elsewhere.example.org" }, data: {},
  })
  expect(crossOrigin.status()).toBe(403)
})

test("amount-first expense drafts ask for context and save only after approval", async ({ page }) => {
  await setup(page)
  await expect(page.getByRole("link", { name: "On this device" })).toBeVisible()
  await ask(page, "Spent ₹350")
  await expect(page.getByRole("heading", { name: "What was it for?" })).toBeVisible()
  await page.getByLabel("Ask a question").fill("tea, cigarettes and chips")
  await button(page, "Review expense").click()
  const dialog = page.getByRole("dialog")
  await expect(dialog.getByLabel("Receipt total (INR)")).toHaveValue("350.00")
  await expect(dialog.getByLabel("Amount (INR)", { exact: true })).toHaveCount(3)
  await expect(button(page, "Save 3 items")).toBeDisabled()
  await page.keyboard.press("Escape")
  await expect(dialog).toHaveCount(0)
  await ask(page, "What did I spend today?")
  await expect(page.locator(".exact-answer")).toContainText("No expenses")
  await ask(page, "Spent 120 on lunch")
  await expect(dialog.getByLabel("Amount (INR)")).toHaveValue("120.00")
  await button(page, "Save expense").click()
  await expect(dialog).toHaveCount(0)
  await ask(page, "What did I spend today?")
  await expect(page.locator(".exact-answer")).toContainText("₹120")
})
