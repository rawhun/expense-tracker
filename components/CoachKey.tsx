"use client"

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react"
import { KeyRound, ShieldCheck, X } from "lucide-react"
import { coachResponse, models, providerNames, validKey, type CoachResponse, type Provider } from "@/lib/coach/contract"
import { providerPassages, redact, type Evidence } from "@/lib/coach/evidence"

type Selection = { provider: Provider; semantic: boolean }
type KeyContext = {
  active: Selection | null
  connect: (provider: Provider, key: string, semantic: boolean) => void
  disconnect: () => void
  explain: (question: string, evidence: Evidence, signal: AbortSignal) => Promise<CoachResponse>
}

const Keyring = createContext<KeyContext | null>(null)
export function useCoachKey() {
  const value = useContext(Keyring)
  if (!value) throw new Error("Coach settings unavailable")
  return value
}

export function CoachKeyProvider({ children }: { children: React.ReactNode }) {
  const secret = useRef("")
  const [active, setActive] = useState<Selection | null>(null)
  const request = useRef<AbortController | null>(null)
  const disconnect = useCallback(() => {
    request.current?.abort()
    request.current = null
    secret.current = ""
    setActive(null)
  }, [])

  useEffect(() => {
    window.addEventListener("pagehide", disconnect)
    return () => {
      window.removeEventListener("pagehide", disconnect)
      request.current?.abort()
      secret.current = ""
    }
  }, [disconnect])

  function connect(provider: Provider, key: string, semantic: boolean) {
    if (!window.isSecureContext) throw new Error("A secure connection is required.")
    if (!validKey(key, provider)) throw new Error("Check the key format for " + providerNames[provider] + ".")
    request.current?.abort()
    secret.current = key
    setActive({ provider, semantic: provider === "openai" && semantic })
  }

  async function explain(question: string, evidence: Evidence, signal: AbortSignal) {
    if (!active || !secret.current) throw new Error("Add a key in Settings before requesting an explanation.")
    if (question !== redact(question)) throw new Error("Remove account details or credentials from the question.")
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    const facts = providerPassages(evidence)
    try {
      const response = await fetch("/api/coach", {
        method: "POST", cache: "no-store", mode: "same-origin", credentials: "omit", redirect: "error",
        referrerPolicy: "origin",
        signal: AbortSignal.any([signal, controller.signal, AbortSignal.timeout(27_000)]),
        headers: { Authorization: "Bearer " + secret.current, "Content-Type": "application/json" },
        body: JSON.stringify({ ...active, question, facts }),
      })
      const result = await response.json().catch(() => null)
      if (!response.ok) throw new Error(typeof result?.error === "string" ? result.error : "Explanation unavailable. Your local result is below.")
      const answer = coachResponse.safeParse(result)
      if (!answer.success || !answer.data.citations.every(id => facts.some(p => p.id === id))) {
        throw new Error("The response was missing valid sources.")
      }
      return answer.data
    } finally {
      if (request.current === controller) request.current = null
    }
  }
  return <Keyring.Provider value={{ active, connect, disconnect, explain }}>{children}</Keyring.Provider>
}

export function CoachKeySettings() {
  const { active, connect, disconnect } = useCoachKey()
  const [provider, setProvider] = useState<Provider>(active?.provider ?? "openai")
  const [semantic, setSemantic] = useState(active?.semantic ?? true)
  const [error, setError] = useState("")
  const field = useRef<HTMLInputElement>(null)
  return <section className="panel key-settings" id="coach-key">
    <div className="section-head">
      <h2>Coach API key</h2>
      <KeyRound size={19} aria-hidden="true"/>
    </div>
    <p className="subtle">Local answers are free. Add your own key to request an explanation from your provider. Its usage charges apply.</p>
    {active ? <>
      <div className="connection-state" role="status">
        <ShieldCheck size={19}/>
        <div><strong>{providerNames[active.provider]} key in memory</strong>
          <p>{models[active.provider]} · {active.semantic ? "Hybrid search" : "Keyword search"}</p>
        </div>
      </div>
      <button type="button" className="btn secondary" onClick={disconnect}><X size={16}/>Forget key</button>
    </> : <form className="form-stack" autoComplete="off" onSubmit={event => {
      event.preventDefault()
      setError("")
      if (!field.current) return
      try {
        connect(provider, field.current.value.trim(), semantic)
        field.current.value = ""
      } catch (e) { setError(e instanceof Error ? e.message : "Check the key.") }
    }}>
      <label className="field">Provider
        <select value={provider} onChange={e => {
          setProvider(e.target.value as Provider)
          setError("")
          if (field.current) field.current.value = ""
        }}>
          <option value="openai">OpenAI · GPT-4.1 mini</option>
          <option value="groq">Groq · GPT-OSS 20B</option>
        </select>
      </label>
      <label className="field">{providerNames[provider]} API key
        <input type="password" placeholder={provider === "openai" ? "sk-…" : "gsk_…"}
          ref={field} maxLength={512} autoComplete="off" required autoCapitalize="off" spellCheck={false}/>
      </label>
      {provider === "openai" && <label className="check-option">
        <input type="checkbox" checked={semantic} onChange={e => setSemantic(e.target.checked)}/>
        <span>Use semantic search
          <small>Also rank the selected evidence with text-embedding-3-small. This can add an embedding request.</small>
        </span>
      </label>}
      {error && <p className="error-copy" role="alert">{error}</p>}
      <button type="submit" className="btn">Use for this tab</button>
    </form>}
    <p className="small">The key clears on reload or when you change ledgers. Only an explicit request in Coach sends the key, question and selected evidence through this app’s server to the chosen provider. The provider’s data policy applies.</p>
  </section>
}
