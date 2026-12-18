import { z } from "zod"
import { type Provider, modelName, type CoachResponse } from "./contract"
import { CoachError, instructions, jsonInstructions, validateAnswer } from "./generate"
import { rerank, type Passage } from "./rank"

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
  if (key && (target.url.includes(key) || target.model.includes(key))) throw new Error("Keep your key out of the URL and model name.")
}

const resultShapes = {
  chat: z.object({ choices: z.array(z.object({ message: z.object({ content: z.string() }) })).min(1) }),
  responses: z.object({ output: z.array(z.object({
    type: z.string(), content: z.array(z.object({ type: z.string(), text: z.string().optional() })).optional(),
  })) }),
  messages: z.object({ content: z.array(z.object({ type: z.string(), text: z.string().optional() })) }),
  gemini: z.object({ candidates: z.array(z.object({ content: z.object({
    parts: z.array(z.object({ text: z.string().optional(), thought: z.boolean().optional() })),
  }) })).min(1) }),
  ollama: z.object({ message: z.object({ content: z.string() }) }),
}
function extract(format: Format, raw: unknown) {
  switch (format) {
    case "chat": return resultShapes.chat.parse(raw).choices[0].message.content
    case "responses": return resultShapes.responses.parse(raw).output.find(m => m.type === "message")?.content?.find(c => c.type === "output_text")?.text
    case "messages": return resultShapes.messages.parse(raw).content.find(c => c.type === "text")?.text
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
    case "chat": return { model, messages, stream: false }
  }
}

// Only called by the browser. A user-supplied host is never requested by our
// server. CORS, redirects, credentials and referrers stay under browser control.
async function limitedJSON(response: Response) {
  const reader = response.body?.getReader()
  if (!reader) throw new Error("Missing response")
  let length = 0, value = ""
  const decoder = new TextDecoder()
  try {
    for (;;) {
      const { value: bytes, done } = await reader.read()
      if (done) break
      length += bytes.byteLength
      if (length > 256 * 1024) {
        await reader.cancel()
        throw new Error("Response too large")
      }
      value += decoder.decode(bytes, { stream: true })
    }
    return JSON.parse(value + decoder.decode()) as unknown
  } finally { reader.releaseLock() }
}

export async function customExplanation(
  target: Destination, key: string, question: string, facts: Passage[], signal: AbortSignal,
): Promise<CoachResponse> {
  const endpoint = resolveEndpoint(target)
  checkKey(target, key)
  const ranked = rerank(question, facts)
  const prompt = JSON.stringify({ question, evidence: ranked })
  if (key && prompt.includes(key)) throw new Error("Remove the API key from the question or sources.")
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
  if ([401, 403].includes(response.status)) throw new Error("The endpoint declined this key. Check the key and authentication method.")
  if (response.status === 429) throw new Error("Usage limit reached. Check your provider’s quota.")
  if (!response.ok) throw new Error("Provider returned HTTP " + response.status + ". Check the API format, URL and model name.")
  try {
    const text = extract(target.format, await limitedJSON(response))?.trim()
    if (!text || (key && text.includes(key))) throw new Error("Untrusted output")
    const clean = text.replace(/^\x60{3}(?:json)?\s*/i, "").replace(/\s*\x60{3}$/, "")
    return validateAnswer(clean, ranked, "keyword")
  } catch (err) {
    if (err instanceof CoachError) throw err
    throw new Error("Unexpected response. Check the API format and choose a model that can return JSON with citations.")
  }
}
