import { defineConfig } from "@playwright/test"

const baseURL = "http://127.0.0.1:3848"

export default defineConfig({
  testDir: "./tests/account",
  timeout: 60000,
  expect: { timeout: 10000 },
  workers: 1,
  use: { baseURL, channel: process.env.PW_CHANNEL || undefined, timezoneId: "Asia/Kolkata" },
  webServer: [
    { command: "node tests/account-fixture.mjs", port: 3898 },
    {
      command: "npm run start -- --hostname 127.0.0.1 --port 3848",
      url: baseURL,
      env: {
        NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:3898",
        NEXT_PUBLIC_SUPABASE_ANON_KEY: "local-fixture",
        NEXT_PUBLIC_SITE_URL: baseURL,
      },
    },
  ],
})
