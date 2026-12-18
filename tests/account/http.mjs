// No Chromium required. Target only the loopback test fixture.
import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"

const base = "http://127.0.0.1:3848"
let cookie = ""
async function submit(path, fields) {
  const html = await (await fetch(base + path, { headers: { cookie } })).text()
  const id = html.match(/name="(\$ACTION_ID_[^"]+)"/)?.[1]
  assert.ok(id, "Missing action on " + path)
  const body = new FormData()
  body.set(id, "")
  for (const [name, value] of Object.entries(fields)) body.set(name, value)
  const response = await fetch(base + path, {
    method: "POST", body, redirect: "manual", headers: { cookie, origin: base },
  })
  assert.equal(response.status, 303)
  cookie = response.headers.getSetCookie().map(c => c.split(";")[0]).join("; ")
  return response.headers.get("location")
}
const ledger = (body) => fetch(base + "/api/ledger", {
  method: body ? "POST" : "GET", headers: { cookie, "Content-Type": "application/json" },
  body: body && JSON.stringify(body),
})
assert.equal((await ledger()).status, 401)
assert.match(await submit("/login", { email: "tester@example.test", password: "fixture-only" }), /dashboard/)
const session = await ledger()
assert.equal(session.status, 200)
assert.match(session.headers.get("cache-control"), /no-store/)
const { userId } = await session.json()
const expense = {
  id: randomUUID(), amount: 350_00, category: "Food & Drinks", label: "Lunch",
  date: new Date().toISOString(), payment: "UPI", note: "", recurring: false, impulse: false,
}
const change = { type: "addExpenses", expenses: [expense], total: null }
assert.equal((await ledger({ userId: randomUUID(), change })).status, 401)
assert.equal((await ledger({ userId, change })).status, 200)
assert.equal((await ledger({ userId, change })).status, 409)
const entries = (await (await ledger()).json()).ledger.expenses
assert.equal(entries.filter(e => e.id === expense.id).length, 1)
assert.deepEqual(entries.find(e => e.id === expense.id), expense)
assert.equal((await ledger({ userId, change: { type: "deleteExpense", id: expense.id } })).status, 200)
console.log("Signed-in session, owner isolation, write, retry, reload and cleanup passed.")
