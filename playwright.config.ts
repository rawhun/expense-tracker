import { defineConfig } from "@playwright/test"

const baseURL = "http://127.0.0.1:3847"

export default defineConfig({
  testDir: "./tests/browser",
  workers: 2,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL,
    channel: process.env.PW_CHANNEL || undefined,
    timezoneId: "Asia/Kolkata",
    colorScheme: "light",
    trace: "retain-on-failure",
  },
  projects: [
    { name: "desktop", use: { viewport: { width: 1366, height: 850 } } },
    { name: "phone", use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
  ],
  webServer: {
    command: "npm run start -- --hostname 127.0.0.1 --port 3847",
    url: baseURL,
    reuseExistingServer: process.env.PW_REUSE_SERVER === "1",
  },
})
