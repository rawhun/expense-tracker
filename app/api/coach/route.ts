import { NextResponse } from "next/server"
import { coachRequest, validKey } from "@/lib/coach/contract"
import { generate, CoachError } from "@/lib/coach/generate"
import { redact } from "@/lib/coach/evidence"
import { requestScope } from "@/lib/coach/network"

export const runtime = "nodejs"
export const maxDuration = 30
const maxBytes = 32 * 1024
const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" }

function failure(error: string, status: number) {
  return NextResponse.json({ error }, { status, headers })
}

async function readJSON(request: Request) {
  const reader = request.body?.getReader()
  if (!reader) return null
  const decoder = new TextDecoder("utf-8", { fatal: true })
  let size = 0, body = ""
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > maxBytes) {
        void reader.cancel().catch(() => {})
        return null
      }
      body += decoder.decode(value, { stream: true })
    }
    return JSON.parse(body + decoder.decode())
  } catch {
    void reader.cancel().catch(() => {})
    return null
  } finally { reader.releaseLock() }
}

export async function POST(request: Request) {
  // This route has no database client, service key or user-selected network host.
  const url = new URL(request.url)
  const origin = request.headers.get("origin")
  // Next may use an internal hostname in request.url. The Host header is the
  // authority the browser reached. Don't derive a target from a forwarded host.
  const host = request.headers.get("host") || url.host
  const protocol = request.headers.get("x-forwarded-proto") === "https" ? "https:" : url.protocol
  const site = request.headers.get("sec-fetch-site")
  if (!origin || origin !== protocol + "//" + host || (site && site !== "same-origin")) {
    return failure("Use the coach on this site.", 403)
  }
  if (protocol !== "https:" && !/^(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/.test(host)) {
    return failure("Use a secure connection.", 403)
  }
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return failure("Expected JSON.", 415)
  }
  if (Number(request.headers.get("content-length")) > maxBytes) return failure("Request too large.", 413)
  const authorization = request.headers.get("authorization")
  if (!authorization?.startsWith("Bearer ")) return failure("Supply your provider key.", 401)
  const key = authorization.slice(7)
  const parsed = coachRequest.safeParse(await readJSON(request))
  if (!parsed.success) return failure("Check the question and selected sources.", 400)
  if (!validKey(key, parsed.data.provider)) return failure("Check the key and selected provider.", 401)
  const question = redact(parsed.data.question)
  if (question !== parsed.data.question) return failure("Remove account details or credentials from the question.", 400)
  const facts = parsed.data.facts.map(f => ({ ...f, text: redact(f.text) }))
  if (parsed.data.model?.includes(key) || [question, ...facts.map(f => f.text)].some(v => v.includes(key))) {
    return failure("Remove credentials from the model name, question or selected sources.", 400)
  }
  const scope = requestScope([request.signal], 24_000)
  try {
    const result = await generate({ ...parsed.data, question, facts }, key, scope.signal)
    return NextResponse.json(result, { headers })
  } catch (error) {
    if (error instanceof CoachError) return failure(error.message, error.status)
    if (scope.signal.aborted || (error instanceof DOMException && /AbortError|TimeoutError/.test(error.name))) {
      return failure("The provider request was cancelled or timed out. Your local result is unchanged.", 504)
    }
    return failure("Could not reach the selected provider. Try again or use the local result.", 502)
  } finally { scope.close() }
}
