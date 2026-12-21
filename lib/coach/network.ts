// Share bounded response parsing and portable cancellation between server and
// browser. AbortSignal.any/timeout aren't available on all supported phones.
export function requestScope(parent: AbortSignal[], timeoutMs: number) {
  const controller = new AbortController()
  const cancel = () => controller.abort()
  for (const signal of parent) {
    if (signal.aborted) cancel()
    else signal.addEventListener("abort", cancel, { once: true })
  }
  const timer = setTimeout(cancel, timeoutMs)
  return {
    signal: controller.signal,
    close() {
      clearTimeout(timer)
      for (const signal of parent) signal.removeEventListener("abort", cancel)
    },
  }
}

// Enforce the limit after transport decompression rather than trusting only
// Content-Length. Malformed UTF-8 and oversized provider responses fail closed.
export async function boundedJSON(response: Response, maxBytes = 256 * 1024): Promise<unknown> {
  if (Number(response.headers.get("content-length")) > maxBytes) {
    await discardBody(response)
    throw new Error("Response too large")
  }
  const reader = response.body?.getReader()
  if (!reader) throw new Error("Missing response")
  let size = 0, text = ""
  const decoder = new TextDecoder("utf-8", { fatal: true })
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > maxBytes) throw new Error("Response too large")
      text += decoder.decode(value, { stream: true })
    }
    return JSON.parse(text + decoder.decode()) as unknown
  } catch {
    // Some streams can stall indefinitely awaiting acknowledgement of cancel.
    void reader.cancel().catch(() => {})
    throw new Error("Invalid or oversized response")
  } finally {
    reader.releaseLock()
  }
}

export async function discardBody(response: Response) {
  // Provider errors are never reflected to users or read into app logs.
  void response.body?.cancel().catch(() => {})
}
