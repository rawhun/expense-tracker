import { z } from "zod"
import { type Provider, modelName, type CoachResponse } from "./contract"
import { CoachError, instructions, jsonInstructions, validateAnswer } from "./generate"
import { rerank, type Passage } from "./rank"
import { boundedJSON, discardBody } from "./network"

export const formats = {
  chat: "OpenAI-compatible chat", responses: "OpenAI Responses",
  messages: "Anthropic Messages", gemini: "Gemini generateContent", ollama: "Ollama chat",
}
export const authModes = {
  bearer: "Authorization: Bearer", "x-api-key": "x-api-key", "api-key": "api-key",
  "x-goog-api-key": "x-goog-api-key", none: "No authentication",
}
export type Format = keyof typeof formats
export type Auth = keyof typeof authModes
export type Destination = { format: Format; url: string; model: string; auth: Auth; exact: boolean }
export type Selection = { provider: Provider; model: string; semantic: boolean } |
  { provider: "custom"; model: string; semantic: false; target: Destination }

export const examples: Record<Format, { url: string; model: string; auth: Auth }> = {
  chat: { url: "https://your-provider.example/v1", model: "provider/model-name", auth: "bearer" },
  responses: { url: "https://api.openai.com/v1", model: "gpt-4.1-mini", auth: "bearer" },
  messages: { url: "https://api.anthropic.com/v1", model: "claude-model-id", auth: "x-api-key" },
  gemini: { url: "https://generativelanguage.googleapis.com/v1beta", model: "gemini-model-id", auth: "x-goog-api-key" },
  ollama: { url: "http://localhost:11434", model: "llama3.2", auth: "none" },
}
export function resolveEndpoint(input: Destination): string {
  const { format, url, exact, auth } = input
  if (!Object.hasOwn(formats, format) || !Object.hasOwn(authModes, auth)) throw new Error("Choose an API format and authentication method.")
  const parsed = modelName.safeParse(input.model)
  if (!parsed.success) throw new Error("Enter the provider’s model ID, not a URL or a key.")
  const model = parsed.data
  if (!url || url.length > 650 || /[\s\\#]|(?:sk-|gsk_)[\w-]{10,}/i.test(url)) throw new Error("Enter an API URL without spaces, credentials or fragments.")
  let target: URL
  try { target = new URL(url) } catch { throw new Error("Enter a complete API URL including https://.") }
  const local = ["127.0.0.1", "localhost", "[::1]"].includes(target.hostname)
  if (target.protocol !== "https:" && !(local && target.protocol === "http:")) {
    throw new Error("Use HTTPS. HTTP is allowed only for a model on this device.")
  }
  if (target.username || target.password || !/^https?:\/\/[^/]+/i.test(url) ||
    target.searchParams.getAll("api-version").length > 1 ||
    [...target.searchParams].some(([k, v]) => k !== "api-version" || !/^[a-z0-9.-]{1,48}$/i.test(v))) {
    throw new Error("Remove credentials and query parameters. Only api-version is supported.")
  }
  if (!exact) {
    let path = target.pathname.replace(/\/+$/, "")
    if (format === "gemini") {
      if (!path) path = "/v1beta"
      if (!path.endsWith(":generateContent")) {
        if (!path.endsWith("/models")) path += "/models"
        path += "/" + encodeURIComponent(model.replace(/^models\//, "")) + ":generateContent"
      }
    } else {
      const route = { chat: "/chat/completions", messages: "/messages", responses: "/responses", ollama: "/api/chat" }[format]
      if (!path && format !== "ollama") path = "/v1"
      if (format === "ollama" && path === "/api") path = ""
      if (!path.endsWith(route)) path += route
    }
    target.pathname = path
  }
  return target.toString()
}

export function checkKey(target: Destination, key: string) {
  if (target.auth !== "none" && (!key || key.length > 2048 || !/^[\x21-\x7e]+$/.test(key))) {
    throw new Error("Enter a valid API key without spaces.")
  }
  if (target.auth === "none" && key) throw new Error("Remove the key to use a provider without authentication.")
  // Also reject a pasted URL containing its encoded key.
  let url = target.url
  for (let n = 0; n < 2; n++) {
    try { url = decodeURIComponent(url) } catch { break }
  }
  if (key && [target.url, url, target.model].some(value => value.includes(key))) {
    throw new Error("Keep your key out of the URL and model name.")
  }
}

const resultShapes = {
  chat: z.object({ choices: z.array(z.object({
    finish_reason: z.literal("stop").optional(),
    message: z.object({ content: z.string(), refusal: z.null().optional(), tool_calls: z.array(z.unknown()).max(0).optional() }),
  })).min(1).max(1) }),
  responses: z.object({ status: z.literal("completed").optional(), output: z.array(z.object({
    type: z.string(), content: z.array(z.object({ type: z.string(), text: z.string().optional() })).optional(),
  })) }),
  messages: z.object({ stop_reason: z.literal("end_turn").optional(), content: z.array(z.object({ type: z.string(), text: z.string().optional() })) }),
  gemini: z.object({ candidates: z.array(z.object({ finishReason: z.literal("STOP").optional(), content: z.object({
    parts: z.array(z.object({ text: z.string().optional(), thought: z.boolean().optional() })),
  }) })).min(1) }),
  ollama: z.object({ done: z.literal(true).optional(), done_reason: z.literal("stop").optional(), message: z.object({ content: z.string() }) }),
}
function extract(format: Format, raw: unknown) {
  switch (format) {
    case "chat": return resultShapes.chat.parse(raw).choices[0].message.content
    case "responses": {
      const output = resultShapes.responses.parse(raw).output.flatMap(m => m.type === "message" ? m.content ?? [] : [])
      if (output.some(c => c.type === "refusal")) return undefined
      return output.filter(c => c.type === "output_text").map(c => c.text).join("")
    }
    case "messages": return resultShapes.messages.parse(raw).content.filter(c => c.type === "text").map(c => c.text).join("")
    case "gemini": return resultShapes.gemini.parse(raw).candidates[0].content.parts.filter(x => !x.thought).map(x => x.text).join("")
    case "ollama": return resultShapes.ollama.parse(raw).message.content
  }
}

function payload({ format, model }: Destination, input: string) {
  const system = instructions + jsonInstructions
  const messages = [{ role: "system", content: system }, { role: "user", content: input }]
  switch (format) {
    case "responses": return { model, store: false, instructions: system, input, max_output_tokens: 1200 }
    case "messages": return { model, system, max_tokens: 1200, messages: messages.slice(1) }
    case "gemini": return {
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: "user", parts: [{ text: input }] }],
      generationConfig: { responseMimeType: "application/json", maxOutputTokens: 1600 },
    }
    case "ollama": return { model, messages, stream: false, format: "json", options: { num_predict: 1200 } }
    case "chat": {
      // Many compatible gateways still use max_tokens. Modern reasoning
      // OpenAI model IDs use the completion-token parameter instead.
      const modern = /^(?:o[134](?:-|$)|gpt-[56](?:-|\.|$))/.test(model)
      return { model, messages, stream: false, ...(modern ? { max_completion_tokens: 4096 } : { max_tokens: 1600 }) }
    }
  }
}

export async function customExplanation(
  target: Destination, key: string, question: string, facts: Passage[], signal: AbortSignal,
): Promise<CoachResponse> {
  const endpoint = resolveEndpoint(target)
  checkKey(target, key)
  const ranked = rerank(question, facts)
  const prompt = JSON.stringify({ question, evidence: ranked })
  if (key && [question, ...ranked.map(f => f.text)].some(value => value.includes(key))) throw new Error("Remove the API key from the question or sources.")
  const headers: Record<string, string> = { "Content-Type": "application/json" }
  if (target.auth === "bearer") headers.Authorization = "Bearer " + key
  else if (target.auth !== "none") headers[target.auth] = key
  if (target.format === "messages") {
    headers["anthropic-version"] = "2023-06-01"
    headers["anthropic-dangerous-direct-browser-access"] = "true"
  }
  const unavailable = "Couldn’t reach this endpoint. Check the URL, network and browser access (CORS)."
  let response: Response
  try {
    response = await fetch(endpoint, {
      method: "POST", headers, body: JSON.stringify(payload(target, prompt)),
      signal, credentials: "omit", referrerPolicy: "no-referrer", mode: "cors", cache: "no-store", redirect: "error",
    })
  } catch {
    throw new Error(signal.aborted ? "The request was cancelled or timed out." : unavailable)
  }
  if (!response.ok) await discardBody(response)
  if ([401, 403].includes(response.status)) throw new Error("The endpoint declined this key. Check the key and authentication method.")
  if (response.status === 429) throw new Error("Usage limit reached. Check your provider’s quota.")
  if (response.status === 402) throw new Error("The endpoint requires credits or a billing change.")
  if (!response.ok) throw new Error("Provider returned HTTP " + response.status + ". Check the API format, URL and model name.")
  try {
    const text = extract(target.format, await boundedJSON(response))?.trim()
    if (!text || (key && text.includes(key))) throw new Error("Untrusted output")
    const clean = text.replace(/^\x60{3}(?:json)?\s*/i, "").replace(/\s*\x60{3}$/, "")
    return validateAnswer(clean, ranked, "keyword", key)
  } catch (err) {
    if (signal.aborted) throw new Error("The request was cancelled or timed out.")
    if (err instanceof CoachError) throw err
    throw new Error("Unexpected response. Check the API format and choose a model that can return JSON with citations.")
  }
}
