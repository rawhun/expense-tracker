// No Chromium required. Target only the loopback test fixture.
import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"

const base = "http://127.0.0.1:3848"
const jar = new Map()
function cookie() { return [...jar].map(([name, value]) => name + "=" + value).join("; ") }
function update(response) {
  for (const value of response.headers.getSetCookie()) {
    const [pair] = value.split(";")
    const i = pair.indexOf("=")
    const name = pair.slice(0, i)
    if (/;\s*Max-Age=0\b/i.test(value) || !pair.slice(i + 1)) jar.delete(name)
    else jar.set(name, pair.slice(i + 1))
  }
  return response
}
async function submit(path, fields) {
  const html = await (await fetch(base + path, { headers: { cookie: cookie() } })).text()
  const id = html.match(/name="(\$ACTION_ID_[^"]+)"/)?.[1]
  assert.ok(id, "Missing action on " + path)
  const body = new FormData()
  body.set(id, "")
  for (const [name, value] of Object.entries(fields)) body.set(name, value)
  const response = await fetch(base + path, {
    method: "POST", body, redirect: "manual", headers: { cookie: cookie(), origin: base },
  })
  assert.equal(response.status, 303)
  update(response)
  for (const value of response.headers.getSetCookie()) assert.match(value, /HttpOnly/i)
  return response.headers.get("location")
}
const ledger = (body, origin = base) => fetch(base + "/api/ledger", {
  method: body ? "POST" : "GET", headers: { cookie: cookie(), "Content-Type": "application/json", origin },
  body: body && JSON.stringify(body),
})
assert.equal((await ledger()).status, 401)
assert.match(await submit("/login", { email: "tester@example.test", password: "fixture-only" }), /dashboard/)
const session = await ledger()
assert.equal(session.status, 200)
assert.match(session.headers.get("cache-control"), /no-store/)
const { userId } = await session.json()
const toggleFixture = async enabled => {
  const result = await fetch("http://127.0.0.1:3898/fixture/unavailable", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ enabled }),
  })
  assert.equal(result.status, 200)
}
await toggleFixture(true)
try {
  assert.equal((await ledger()).status, 503)
} finally {
  await toggleFixture(false)
}
assert.equal((await ledger()).status, 200)
const expense = {
  id: randomUUID(), amount: 350_00, category: "Food & Drinks", label: "Lunch",
  date: new Date().toISOString(), payment: "UPI", note: "", recurring: false, impulse: false,
}
const change = { type: "addExpenses", expenses: [expense], total: null }
assert.equal((await ledger({ userId: randomUUID(), change })).status, 401)
assert.equal((await ledger({ userId, change }, "https://attacker.invalid")).status, 403)
assert.equal((await fetch(base + "/api/ledger", {
  method: "POST", headers: { cookie: cookie(), "Content-Type": "application/json", origin: base },
  body: "x".repeat(160 * 1024 + 1),
})).status, 413)
assert.equal((await ledger({ userId, change })).status, 200)
assert.equal((await ledger({ userId, change })).status, 409)
const entries = (await (await ledger()).json()).ledger.expenses
assert.equal(entries.filter(e => e.id === expense.id).length, 1)
assert.deepEqual(entries.find(e => e.id === expense.id), expense)
const modified = { ...expense, label: "Lunch with friends" }
assert.equal((await ledger({ userId, change: { type: "editExpense", expense: modified } })).status, 400)
assert.equal((await ledger({ userId, change: { type: "editExpense", expense: modified }, expected: expense })).status, 200)
assert.equal((await ledger({ userId, change: { type: "deleteExpense", id: expense.id }, expected: expense })).status, 409)
assert.equal((await ledger({ userId, change: { type: "settings", settings: { name: "Example", currency: "USD" } } })).status, 409)
assert.equal((await ledger({ userId, change: { type: "deleteExpense", id: expense.id }, expected: modified })).status, 200)

const goal = { id: randomUUID(), title: "Synthetic trip", target: 100000, saved: 0, deadline: null }
const goalEdit = { ...goal, title: "Latest trip" }
assert.equal((await ledger({ userId, change: { type: "addGoal", goal } })).status, 200)
assert.equal((await ledger({ userId, change: { type: "editGoal", goal: goalEdit, previous: 0 }, expected: goal })).status, 200)
assert.equal((await ledger({ userId, change: { type: "editGoal", goal: { ...goal, saved: 50 }, previous: 0 }, expected: goal })).status, 409)
assert.equal((await ledger({ userId, change: { type: "deleteGoal", id: goal.id }, expected: goalEdit })).status, 200)
assert.equal((await ledger({ userId, change: { type: "settings", settings: { name: "Example", currency: "USD" } } })).status, 200)

// No email is sent: the fixture stores only the PKCE challenge in memory.
assert.match(await submit("/forgot-password", { email: "tester@example.test" }), /recovery-sent/)
const flow = [...jar.keys()].map(name => name.match(/-flow-([a-zA-Z0-9_-]{8,64})-code-verifier/)).find(Boolean)?.[1]
assert.ok(flow, "Expected PKCE flow verifier cookie")
const callback = await fetch(base + "/api/auth/callback?code=synthetic-recovery-code&sb_flow_id=" + flow, {
  redirect: "manual", headers: { cookie: cookie() },
})
assert.equal(callback.status, 307)
assert.match(callback.headers.get("location"), /reset-password$/)
assert.match(callback.headers.get("cache-control"), /no-store/)
update(callback)
assert.ok(jar.has("hc-password-recovery"))
assert.match(await submit("/reset-password", { password: "new-fixture-password", confirm: "mismatched" }), /mismatch/)
assert.match(await submit("/reset-password", { password: "new-fixture-password", confirm: "new-fixture-password" }), /reset-success/)
assert.equal((await ledger()).status, 401)
assert.match(await submit("/login", { email: "tester@example.test", password: "new-fixture-password" }), /dashboard/)
assert.equal((await ledger()).status, 200)
console.log("Account HTTP fixture: sign-in, secure cookies, owner/origin isolation, retries, stale preimages, currency lock, cleanup and PKCE password recovery passed.")
