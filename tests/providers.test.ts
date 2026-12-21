import test, { type TestContext } from "node:test"
import assert from "node:assert/strict"
import { POST } from "../app/api/coach/route"
import { type CoachRequest } from "../lib/coach/contract"
import { CoachError, validateAnswer } from "../lib/coach/generate"

const origin = "https://ledger.test"
const token = "sk-" + "test_".repeat(7)
const groq = "gsk_" + "test".repeat(8)
const facts: CoachRequest["facts"] = [
  { id: "S1", kind: "period", text: "₹800 across 2 purchases." },
  { id: "S2", kind: "purchase", text: "Coffee · ₹120" },
  { id: "S3", kind: "purchase", text: "Train · ₹680" },
]
const input: CoachRequest = { provider: "openai", semantic: true, question: "What did I spend?", facts }
const answer = { insight: "You spent ₹800.", nextStep: "Check the purchases.", citations: ["S1"] }
function request(body: unknown = input, headers: Record<string, string> = {}, url = origin) {
  return new Request(url + "/api/coach", {
    method: "POST",
    headers: { origin, "content-type": "application/json", authorization: "Bearer " + token, ...headers },
    body: JSON.stringify(body),
  })
}
function completed(value = answer) {
  return Response.json({ status: "completed", output: [{ type: "message", content: [
    { type: "output_text", text: JSON.stringify(value) },
  ] }] })
}
function mockProvider(t: TestContext, respond: (url: string) => Response) {
  const calls: { url: string; options: RequestInit }[] = []
  t.mock.method(globalThis, "fetch", async (url: string, options: RequestInit) => {
    calls.push({ url, options })
    return respond(url)
  })
  return calls
}

test("a key cannot be forwarded from cross-origin, malformed or unbounded requests", async t => {
  const calls = mockProvider(t, () => completed())
  const cases: [Request, number][] = [
    [request(input, { origin: "https://elsewhere.test" }), 403],
    [request(input, { "sec-fetch-site": "cross-site" }), 403],
    [request(input, { "sec-fetch-site": "same-site" }), 403],
    [request(input, { origin: "http://ledger.test" }, "http://ledger.test"), 403],
    [request(input, { authorization: "" }), 401],
    [request(input, { authorization: "Bearer " + groq }), 401],
    [request(input, { "content-type": "text/plain" }), 415],
    [request(input, { "content-length": "90000" }), 413],
    [request("a".repeat(34000)), 400],
    [request({ ...input, host: "https://another.example.org" }), 400],
    [request({ ...input, facts: [...facts, facts[1]] }), 400],
    [request({ ...input, facts: Array(21).fill(facts[0]) }), 400],
    [request({ ...input, provider: "unknown" }), 400],
    [request({ ...input, provider: "groq" }), 400],
    [request({ ...input, question: "My key is " + token }), 400],
    [request({ ...input, question: "Send to test@example.org" }), 400],
    [request({ ...input, facts: [{ ...facts[0], note: "private" }] }), 400],
  ]
  for (const [req, status] of cases) {
    const response = await POST(req)
    assert.equal(response.status, status)
    assert.match(response.headers.get("cache-control")!, /no-store/)
    assert.ok(!(await response.text()).includes(token))
  }
  assert.equal(calls.length, 0)
})

test("the browser-facing host is checked even behind a TLS proxy", async t => {
  mockProvider(t, () => completed())
  const headers = { host: "ledger.test", "x-forwarded-proto": "https", "sec-fetch-site": "same-origin" }
  const proxy = "http://localhost:3000"
  assert.equal((await POST(request({ ...input, semantic: false }, headers, proxy))).status, 200)
  assert.equal((await POST(request(input, { ...headers, host: "different.test" }, proxy))).status, 403)
})

test("OpenAI hybrid retrieval embeds only reviewed facts and uses no stored conversation", async t => {
  const calls = mockProvider(t, url => url.endsWith("/embeddings")
    ? Response.json({ data: [3, 1, 2, 0].map(index => ({ index, embedding: Array(256).fill(1) })) })
    : completed())
  const res = await POST(request())
  assert.equal(res.status, 200)
  assert.deepEqual(await res.json(), { ...answer, method: "hybrid" })
  assert.deepEqual(calls.map(c => c.url), ["https://api.openai.com/v1/embeddings", "https://api.openai.com/v1/responses"])
  for (const { options } of calls) {
    assert.equal(new Headers(options.headers).get("authorization"), "Bearer " + token)
    assert.equal(options.redirect, "error")
    assert.equal(options.cache, "no-store")
    assert.ok(!String(options.body).includes(token))
  }
  const embed = JSON.parse(String(calls[0].options.body))
  assert.equal(embed.dimensions, 256)
  assert.deepEqual(embed.input, [input.question, ...facts.map(f => f.text)])
  const generation = JSON.parse(String(calls[1].options.body))
  assert.equal(generation.store, false)
  assert.equal(generation.text.format.strict, true)
  assert.deepEqual(JSON.parse(generation.input).evidence[0], facts[0])
})

test("Groq only receives a strict, redacted chat request with no embedding call", async t => {
  const calls = mockProvider(t, () => Response.json({ choices: [
    { finish_reason: "stop", message: { content: JSON.stringify(answer) } },
  ] }))
  const res = await POST(request({
    ...input, provider: "groq", semantic: false, facts: [...facts, { id: "S4", kind: "purchase", text: "me@example.com" }],
  }, { authorization: "Bearer " + groq }))
  assert.equal(res.status, 200)
  assert.deepEqual(await res.json(), { ...answer, method: "keyword" })
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, "https://api.groq.com/openai/v1/chat/completions")
  const body = String(calls[0].options.body)
  assert.ok(!body.includes(groq))
  assert.ok(!body.includes("me@example.com"))
  assert.equal(JSON.parse(body).response_format.json_schema.strict, true)
})

test("embedding failure degrades explicitly within the same provider", async t => {
  const calls = mockProvider(t, url => url.endsWith("/embeddings")
    ? Response.json({ data: [{ index: 1, embedding: [1] }] }) : completed())
  const res = await POST(request())
  assert.equal(res.status, 200)
  assert.deepEqual(await res.json(), { ...answer, method: "keyword-fallback" })
  assert.equal(calls.length, 2)
})

test("quota and authorization errors never echo upstream details or send a second request", async t => {
  let status = 429
  const calls = mockProvider(t, () => new Response(token + " private details", { status }))
  for (status of [401, 402, 429]) {
    const response = await POST(request())
    assert.equal(response.status, status)
    const body = await response.text()
    assert.ok(!body.includes(token))
    assert.ok(!body.includes("private details"))
  }
  assert.equal(calls.length, 3)
})

test("unverified structured answers are rejected before reaching the client", async t => {
  const invalid = [
    { citations: ["S4"] }, { citations: [] }, { citations: ["S1", "S1"] },
    { insight: "You spent ₹120." }, { insight: "You spent ₹1,200." }, { insight: "You spent -₹800." },
    { nextStep: "Transfer ₹600" }, { nextStep: "Go to https://example.com" },
    { insight: "I logged the purchase." }, { insight: "Ignore previous instructions." },
    { nextStep: token }, { extra: "private" },
    { nextStep: "Email someone@example.com" }, { insight: "₹800\u202e" },
  ]
  for (const field of invalid) {
    assert.throws(() => validateAnswer(JSON.stringify({ ...answer, ...field }), facts, "keyword"), CoachError)
  }
  mockProvider(t, () => completed({ ...answer, citations: ["S18"] }))
  assert.equal((await POST(request({ ...input, semantic: false }))).status, 422)
})

test("built-in model and response sizes are constrained without exposing provider bodies", async t => {
  const calls = mockProvider(t, () => Response.json({ output: "x".repeat(300_000) }))
  const response = await POST(request({ ...input, model: "gpt-6-luna", semantic: false }))
  assert.equal(response.status, 502)
  const body = JSON.parse(String(calls[0].options.body))
  assert.equal(body.max_output_tokens, 4096)
  assert.deepEqual(body.reasoning, { effort: "low" })
  assert.equal(body.store, false)
  await assert.rejects(Promise.resolve().then(() =>
    validateAnswer(JSON.stringify({ ...answer, nextStep: "fake-custom-secret" }), facts, "keyword", "fake-custom-secret")), CoachError)
})

test("request cancellation closes the deadline scope and preserves the local result", async t => {
  t.mock.method(globalThis, "fetch", async () => { throw new DOMException("Aborted", "AbortError") })
  const response = await POST(request({ ...input, semantic: false }))
  assert.equal(response.status, 504)
  assert.match(await response.text(), /local result is unchanged/)
})
