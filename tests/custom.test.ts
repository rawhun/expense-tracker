import test from "node:test"
import assert from "node:assert/strict"
import { customExplanation, resolveEndpoint, checkKey, type Destination, type Format } from "../lib/coach/custom"
import { coachRequest } from "../lib/coach/contract"

const target: Destination = { url: "https://gateway.example/v1/", format: "chat", model: "lab/experiment-2:7b", auth: "bearer", exact: false }
const token = "fake-token-" + "a".repeat(18)
const facts = Array.from({ length: 16 }, (_, i) => ({ id: "S" + (i + 1), text: "₹100 on tea", kind: "purchase" }))
const reply = JSON.stringify({ insight: "Tea cost ₹100.", nextStep: "", citations: ["S1"] })

test("resolves base or full URLs without doubling paths or putting keys in URLs", () => {
  const at = (patch: Partial<Destination>) => resolveEndpoint({ ...target, ...patch })
  assert.equal(at({}), "https://gateway.example/v1/chat/completions")
  assert.equal(at({ url: at({}) }), at({}))
  assert.equal(at({ url: "https://gateway.example/other?api-version=2026-01-01", exact: true }), "https://gateway.example/other?api-version=2026-01-01")
  assert.equal(at({ url: "http://127.0.0.1:11434", format: "ollama" }), "http://127.0.0.1:11434/api/chat")
  assert.equal(at({ url: "https://api.example", format: "messages" }), "https://api.example/v1/messages")
  assert.equal(at({ url: "https://api.example", format: "gemini", model: "gemini-demo" }), "https://api.example/v1beta/models/gemini-demo:generateContent")
  for (const url of ["http://example.com", "http://127.0.0.1.example.com", "file:///test", "https://user:pw@host.test", "https://host.test/#key", "https://api.example?key=demo"]) assert.throws(() => at({ url }))
  assert.throws(() => at({ model: "../secret" }))
  assert.throws(() => checkKey(target, "bad\nkey"))
  assert.throws(() => checkKey({ ...target, auth: "none" }, token))
  assert.throws(() => checkKey({ ...target, url: "https://gateway.example/" + encodeURIComponent("abc+123456789") }, "abc+123456789"))
  assert.throws(() => at({ url: "https://api.example?api-version=2025-01-01&api-version=2026-01-01" }))
  assert.throws(() => at({ model: "https://external.example/model" }))
  assert.equal(coachRequest.safeParse({ provider: "custom", semantic: false, target, question: "Tea?", facts }).success, false)
})

const formats: Record<Format, { raw: unknown; auth: Destination["auth"] }> = {
  chat: { raw: { choices: [{ message: { content: reply } }] }, auth: "bearer" },
  responses: { raw: { output: [{ type: "message", content: [{ type: "output_text", text: reply }] }] }, auth: "api-key" },
  messages: { raw: { content: [{ type: "text", text: reply }] }, auth: "x-api-key" },
  gemini: { raw: { candidates: [{ content: { parts: [{ text: reply }] } }] }, auth: "x-goog-api-key" },
  ollama: { raw: { message: { content: reply } }, auth: "none" },
}

for (const format of Object.keys(formats) as Format[]) test(format + " sends only ranked facts and selected authentication", async t => {
  const { auth, raw } = formats[format]
  const config = { ...target, format, auth }
  let sent: RequestInit | undefined
  t.mock.method(globalThis, "fetch", async (url: string, options: RequestInit) => {
    assert.equal(url, resolveEndpoint(config))
    sent = options
    return Response.json(raw)
  })
  const value = await customExplanation(config, auth === "none" ? "" : token, "Tea?", facts, new AbortController().signal)
  assert.equal(value.insight, "Tea cost ₹100.")
  assert.equal(sent?.credentials, "omit")
  assert.equal(sent?.redirect, "error")
  assert.equal(sent?.referrerPolicy, "no-referrer")
  const headers = new Headers(sent?.headers)
  if (auth === "none") assert.equal(headers.has("authorization"), false)
  else if (auth === "bearer") assert.equal(headers.get("authorization"), "Bearer " + token)
  else assert.equal(headers.get(auth), token)
  const body = String(sent?.body)
  assert.ok(!body.includes(token))
  assert.ok(body.includes("S1"))
  assert.ok(!body.includes("S16"))
  if (format !== "gemini") assert.equal(JSON.parse(body).model, target.model)
  if (format === "chat") assert.equal(JSON.parse(body).max_tokens, 1600)
})

test("provider text, hostile errors, invented figures, and uncited JSON fail closed", async t => {
  let response: Response
  t.mock.method(globalThis, "fetch", async () => response)
  for (const content of ["", token, reply.replace("₹100", "₹199"), reply.replace("S1", "S18"), "x".repeat(280000)]) {
    response = Response.json({ choices: [{ message: { content } }] })
    await assert.rejects(customExplanation(target, token, "Tea?", facts, new AbortController().signal),
      (e: Error) => !e.message.includes(token))
  }
  response = new Response(token, { status: 429 })
  await assert.rejects(customExplanation(target, token, "Tea?", facts, new AbortController().signal), /quota/)
})

test("truncated, blocked, refused, or unfinished generations are not accepted", async t => {
  let response: Response
  t.mock.method(globalThis, "fetch", async () => response)
  const incomplete: [Format, unknown][] = [
    ["chat", { choices: [{ finish_reason: "length", message: { content: reply } }] }],
    ["chat", { choices: [{ finish_reason: "stop", message: { content: reply, refusal: "No" } }] }],
    ["responses", { status: "incomplete", output: [{ type: "message", content: [{ type: "output_text", text: reply }] }] }],
    ["messages", { stop_reason: "max_tokens", content: [{ type: "text", text: reply }] }],
    ["gemini", { candidates: [{ finishReason: "SAFETY", content: { parts: [{ text: reply }] } }] }],
    ["ollama", { done: false, message: { content: reply } }],
  ]
  for (const [format, raw] of incomplete) {
    response = Response.json(raw)
    await assert.rejects(customExplanation({ ...target, format }, token, "Tea?", facts, new AbortController().signal))
  }
})

test("a provider cannot return a secret through JSON escapes or bypass the response bound", async t => {
  let response: Response
  t.mock.method(globalThis, "fetch", async () => response)
  const key = "dummykeyXYZ"
  response = Response.json({ choices: [{ message: { content: reply.replace("Tea cost ₹100.", "\\u0064ummykeyXYZ") } }] })
  await assert.rejects(customExplanation(target, key, "Tea?", facts, new AbortController().signal), (err: Error) => !err.message.includes(key))
  response = Response.json(formats.chat.raw, { headers: { "Content-Length": "999999" } })
  await assert.rejects(customExplanation(target, key, "Tea?", facts, new AbortController().signal))
})
