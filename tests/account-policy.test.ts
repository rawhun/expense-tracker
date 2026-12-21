import { test } from "node:test"
import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { authNotice, cookiePolicy, recoveryMarker, validEmail, validNewPassword } from "../lib/supabase/auth-policy"
import { ledgerRequest, maxLedgerBytes, readLedgerJSON, sameOriginMutation } from "../lib/supabase/ledger-policy"

test("auth notices, credentials and recovery markers have bounded validated inputs", async () => {
  assert.equal(authNotice("https://phish.invalid"), undefined)
  assert.equal(authNotice(["credentials"]), undefined)
  assert.match(authNotice("credentials") || "", /password/)
  assert.equal(validEmail("tester@example.test"), true)
  assert.equal(validEmail("x"), false)
  assert.equal(validNewPassword("short"), false)
  assert.equal(validNewPassword("a secure passphrase"), true)
  assert.equal(validNewPassword("é".repeat(36)), true)
  assert.equal(validNewPassword("é".repeat(37)), false)
  assert.equal(validNewPassword("a".repeat(73)), false)
  assert.equal((await recoveryMarker("test")).length, 64)
  assert.notEqual(await recoveryMarker("test"), await recoveryMarker("other"))
  assert.deepEqual(cookiePolicy("example.test"), { httpOnly: true, secure: true, sameSite: "lax", path: "/" })
  assert.equal(cookiePolicy("localhost:3000").secure, false)
  assert.equal(cookiePolicy("localhost:3000", "https").secure, true)
})

test("ledger mutations require their HTTPS origin or loopback in development", () => {
  const request = (url: string, headers: Record<string, string>) => new Request(url, { method: "POST", headers })
  assert.equal(sameOriginMutation(request("https://app.example.test/api/ledger", { origin: "https://app.example.test", "sec-fetch-site": "same-origin" })), true)
  assert.equal(sameOriginMutation(request("https://app.example.test/api/ledger", { origin: "https://elsewhere.test" })), false)
  assert.equal(sameOriginMutation(request("https://app.example.test/api/ledger", { origin: "https://app.example.test", "sec-fetch-site": "cross-site" })), false)
  assert.equal(sameOriginMutation(request("https://app.example.test/api/ledger", {})), false)
  assert.equal(sameOriginMutation(request("http://app.example.test/api/ledger", { origin: "http://app.example.test" })), false)
  assert.equal(sameOriginMutation(request("http://127.0.0.1:3000/api/ledger", { origin: "http://127.0.0.1:3000" })), true)
  assert.equal(sameOriginMutation(request("http://internal/api/ledger", { origin: "https://app.example.test", host: "app.example.test", "x-forwarded-proto": "https" })), true)
})

test("oversized and malformed streamed JSON is rejected", async () => {
  const request = (body: BodyInit, headers?: HeadersInit) => new Request("https://app.example.test/api/ledger", { method: "POST", headers, body })
  assert.deepEqual(await readLedgerJSON(request('{"hello":1}')), { status: 200, value: { hello: 1 } })
  assert.deepEqual(await readLedgerJSON(request("{bad}")), { status: 400 })
  assert.deepEqual(await readLedgerJSON(request(new Uint8Array([0xff, 0xfe]))), { status: 400 })
  assert.deepEqual(await readLedgerJSON(request("x", { "Content-Length": String(maxLedgerBytes + 1) })), { status: 413 })
  assert.deepEqual(await readLedgerJSON(request("x".repeat(maxLedgerBytes + 1))), { status: 413 })
})

test("edit/delete require an appropriate expected record and matching identity", () => {
  const userId = randomUUID()
  const expense = { id: randomUUID(), label: "Food", amount: 50000, category: "Other", date: "2026-12-01T12:00:00.000Z", payment: "", note: "", recurring: false, impulse: false }
  const goal = { id: randomUUID(), title: "Trip", target: 100000, saved: 1000, deadline: null }
  const edit = { type: "editExpense", expense: { ...expense, label: "Coffee" } }
  assert.equal(ledgerRequest.safeParse({ userId, change: edit }).success, false)
  assert.equal(ledgerRequest.safeParse({ userId, change: edit, expected: { ...expense, id: randomUUID() } }).success, false)
  assert.equal(ledgerRequest.safeParse({ userId, change: edit, expected: expense }).success, true)
  assert.equal(ledgerRequest.safeParse({ userId, change: { type: "deleteExpense", id: expense.id }, expected: { ...goal, id: expense.id } }).success, false)
  assert.equal(ledgerRequest.safeParse({ userId, change: { type: "deleteExpense", id: expense.id }, expected: expense }).success, true)
  assert.equal(ledgerRequest.safeParse({ userId, change: { type: "editGoal", goal, previous: 999 }, expected: goal }).success, false)
  assert.equal(ledgerRequest.safeParse({ userId, change: { type: "editGoal", goal, previous: 1000 }, expected: goal }).success, true)
  assert.equal(ledgerRequest.safeParse({ userId, change: { type: "addGoal", goal }, expected: goal }).success, false)
})
