import { expect, test } from "@playwright/test"

test("dashboard, tab, and install icons load with the spending artwork", async ({ page, request }) => {
  await page.goto("/")
  const panel = page.locator(".total-panel")
  await expect(panel).toBeVisible()
  expect(await panel.evaluate(el => getComputedStyle(el, "::before").backgroundImage)).toContain("/wallet.webp")
  const manifest = await request.get("/manifest.webmanifest")
  expect(manifest.ok()).toBeTruthy()
  const { icons } = await manifest.json()
  expect(icons).toContainEqual(expect.objectContaining({ purpose: "maskable", sizes: "512x512" }))
  const links = await page.locator('link[rel="icon"], link[rel="apple-touch-icon"]').evaluateAll(
    nodes => nodes.map(node => (node as HTMLLinkElement).href)
  )
  expect(links.map(url => new URL(url).pathname)).toEqual(expect.arrayContaining(["/favicon.ico", "/icon.svg", "/apple-icon.png"]))
  for (const src of [...links, ...icons.map((icon: { src: string }) => icon.src), "/wallet.webp"]) {
    const response = await request.get(src)
    expect(response.status(), src).toBe(200)
    expect(response.headers()["content-type"], src).toMatch(/^image\//)
  }
})
