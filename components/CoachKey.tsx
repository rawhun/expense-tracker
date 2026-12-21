"use client"

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react"
import { KeyRound, ShieldCheck, X } from "lucide-react"
import { coachResponse, modelName, models, providerNames, validKey, type CoachResponse } from "@/lib/coach/contract"
import { authModes, checkKey, customExplanation, examples, formats, resolveEndpoint, type Selection, type Destination, type Format, type Auth } from "@/lib/coach/custom"
import { providerPassages, redact, type Evidence } from "@/lib/coach/evidence"
import { boundedJSON, requestScope } from "@/lib/coach/network"


type KeyContext = {
  active: Selection | null
  connect: (selection: Selection, key: string) => void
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

  function connect(selection: Selection, key: string) {
    if (!window.isSecureContext) throw new Error("A secure connection is required.")
    if (!modelName.safeParse(selection.model).success) throw new Error("Enter a valid model ID.")
    if (selection.provider === "custom") {
      resolveEndpoint(selection.target)
      checkKey(selection.target, key)
    } else if (!validKey(key, selection.provider)) throw new Error("Check the key format for " + providerNames[selection.provider] + ".")
    else if (selection.model.includes(key)) throw new Error("Keep your key out of the model name.")
    request.current?.abort()
    secret.current = key
    setActive(selection)
  }

  async function explain(question: string, evidence: Evidence, signal: AbortSignal) {
    if (!active) throw new Error("Add a key in Settings before requesting an explanation.")
    if (question !== redact(question)) throw new Error("Remove account details or credentials from the question.")
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    const facts = providerPassages(evidence)
    const scope = requestScope([signal, controller.signal], 27_000)
    const key = secret.current
    try {
      const deadline = scope.signal
      if (active.provider === "custom") return await customExplanation(active.target, key, question, facts, deadline)
      if (JSON.stringify([question, facts]).includes(key)) throw new Error("Remove the key from the question or sources.")
      const response = await fetch("/api/coach", {
        method: "POST", cache: "no-store", mode: "same-origin", credentials: "omit", redirect: "error",
        referrerPolicy: "origin",
        signal: deadline,
        headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
        body: JSON.stringify({ ...active, question, facts }),
      })
      const result = await boundedJSON(response, 16 * 1024).catch(() => null)
      if (!response.ok) {
        const issue = result && typeof result === "object" && "error" in result && typeof result.error === "string" ? result.error : ""
        throw new Error(issue && issue.length <= 240 && !issue.includes(key) && issue === redact(issue)
          ? issue : "Explanation unavailable. Your local result is below.")
      }
      const answer = coachResponse.safeParse(result)
      if (!answer.success || JSON.stringify(answer.data).includes(key) || !answer.data.citations.every(id => facts.some(p => p.id === id))) {
        throw new Error("The response was missing valid sources.")
      }
      return answer.data
    } finally {
      scope.close()
      if (request.current === controller) request.current = null
    }
  }
  return <Keyring.Provider value={{ active, connect, disconnect, explain }}>{children}</Keyring.Provider>
}

export function CoachKeySettings() {
  const { active, connect, disconnect } = useCoachKey()
  const [provider, setProvider] = useState<Selection["provider"]>(active?.provider ?? "openai")
  const [semantic, setSemantic] = useState(active?.semantic ?? true)
  const [model, setModel] = useState(active?.model ?? models.openai)
  const [format, setFormat] = useState<Format>(active?.provider === "custom" ? active.target.format : "chat")
  const [url, setUrl] = useState(active?.provider === "custom" ? active.target.url : "")
  const [exact, setExact] = useState(active?.provider === "custom" ? active.target.exact : false)
  const [auth, setAuth] = useState<Auth>(active?.provider === "custom" ? active.target.auth : "bearer")
  const [error, setError] = useState("")
  const [checking, setChecking] = useState(false)
  const [checked, setChecked] = useState(false)
  const field = useRef<HTMLInputElement>(null)
  const check = useRef<AbortController | null>(null)
  useEffect(() => () => check.current?.abort(), [])
  const custom = provider === "custom"
  const needsKey = !custom || auth !== "none"
  const target: Destination = { url: url.trim(), format, model: model.trim(), auth, exact }
  let endpoint = ""
  if (custom && target.url && target.model) {
    try { endpoint = resolveEndpoint(target) } catch { /* Explain on submit. */ }
  }

  function reset(clear = false) {
    setError("")
    setChecked(false)
    if (clear && field.current) field.current.value = ""
  }
  function configuration(): Selection {
    if (provider === "custom") return { provider, target, model: target.model, semantic: false }
    return { provider, semantic: provider === "openai" && semantic, model: model.trim() }
  }
  async function testEndpoint() {
    if (checking) return
    if (!window.isSecureContext) { setError("A secure connection is required."); return }
    reset()
    const controller = new AbortController()
    check.current = controller
    setChecking(true)
    try {
      const key = field.current?.value.trim() ?? ""
      const scope = requestScope([controller.signal], 25_000)
      try {
        await customExplanation(target, key, "What did I spend?", [
          { id: "S1", kind: "period", text: "Fictional example: ₹100 spent on groceries." },
        ], scope.signal)
        if (!controller.signal.aborted) setChecked(true)
      } finally { scope.close() }
    } catch (e) {
      if (!controller.signal.aborted) setError(e instanceof Error ? e.message : "Connection test failed.")
    } finally {
      if (check.current === controller) {
        check.current = null
        setChecking(false)
      }
    }
  }
  return <section className="panel key-settings" id="coach-key">
    <div className="section-head">
      <h2>Coach API key</h2>
      <KeyRound size={19} aria-hidden="true"/>
    </div>
    <p className="subtle">Local answers are free. Choose a model for optional explanations. Provider charges may apply.</p>
    {active ? <>
      <div className="connection-state" role="status">
        <ShieldCheck size={19}/>
        <div><strong>{active.provider === "custom" && active.target.auth === "none" ? "Endpoint in memory" : providerNames[active.provider] + " key in memory"}</strong>
          <p>{active.model} · {active.semantic ? "Hybrid search" : "Keyword search"}</p>
          {active.provider === "custom" && <p>{formats[active.target.format]} · {resolveEndpoint(active.target)}</p>}
        </div>
      </div>
      <button type="button" className="btn secondary" onClick={() => {
        disconnect()
        reset(true)
        setProvider("openai")
        setModel(models.openai)
        setUrl("")
        setFormat("chat")
        setExact(false)
        setAuth("bearer")
      }}><X size={16}/>{active.provider === "custom" && active.target.auth === "none" ? "Forget endpoint" : "Forget key"}</button>
    </> : <form className="form-stack" autoComplete="off" onSubmit={event => {
      event.preventDefault()
      if (checking) return
      reset()
      try {
        connect(configuration(), field.current?.value.trim() ?? "")
        if (field.current) field.current.value = ""
      } catch (e) { setError(e instanceof Error ? e.message : "Check the configuration.") }
    }}>
      <fieldset disabled={checking} className="form-stack">
        <label className="field">Provider
          <select value={provider} onChange={e => {
            const next = e.target.value as Selection["provider"]
            setProvider(next)
            setModel(next === "custom" ? "" : models[next])
            reset(true)
          }}>
            <option value="openai">OpenAI</option>
            <option value="groq">Groq</option>
            <option value="custom">Custom provider or local model</option>
          </select>
        </label>
        {custom && <>
          <label className="field">API format
            <select value={format} onChange={e => {
              const next = e.target.value as Format
              setFormat(next)
              setUrl(next === "chat" ? "" : examples[next].url)
              setModel("")
              setAuth(examples[next].auth)
              setExact(false)
              reset(true)
            }}>
              {Object.entries(formats).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
            </select>
          </label>
          <label className="field">API URL
            <input type="url" required maxLength={650} spellCheck={false} autoCapitalize="off" autoComplete="off"
              value={url} onChange={e => { setUrl(e.target.value); reset(true) }} placeholder={examples[format].url}/>
          </label>
          <label className="check-option">
            <input type="checkbox" checked={exact} onChange={e => { setExact(e.target.checked); reset(true) }}/>
            <span>Use this exact URL<small>Leave off to append the standard API path.</small></span>
          </label>
        </>}
        <label className="field">Model name
          <input value={model} onChange={e => { setModel(e.target.value); reset() }} spellCheck={false}
            required maxLength={200} autoCapitalize="off" autoComplete="off" placeholder={provider === "custom" ? examples[format].model : models[provider]}/>
        </label>
        {custom && <label className="field">Authentication
          <select value={auth} onChange={e => { setAuth(e.target.value as Auth); reset(true) }}>
            {Object.entries(authModes).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
          </select>
        </label>}
        {needsKey && <label className="field">{providerNames[provider]} API key
          <input type="password" placeholder={custom ? "Provider key" : provider === "openai" ? "sk-…" : "gsk_…"}
            ref={field} maxLength={custom ? 2048 : 512} onChange={() => reset()} autoComplete="off" required autoCapitalize="off" spellCheck={false}/>
        </label>}
        {provider === "openai" && <label className="check-option">
          <input type="checkbox" checked={semantic} onChange={e => setSemantic(e.target.checked)}/>
          <span>Use semantic search
            <small>Rank evidence with text-embedding-3-small. This can add an embedding request.</small>
          </span>
        </label>}
        {custom && <div className="target-review">
          {endpoint && <p className="small">Destination <strong>{endpoint}</strong></p>}
          <p className="small">Only use a server you trust. It must allow browser requests (CORS). Testing sends one fictional ₹100 question, with no entries from your ledger. It may be billed.</p>
          <button type="button" className="btn secondary" onClick={testEndpoint} disabled={!endpoint}>{checking ? "Testing…" : "Test connection"}</button>
        </div>}
        {checked && <p className="small" role="status">Connected. The model returned a valid source reference.</p>}
        {error && <p className="error-copy" role="alert">{error}</p>}
        <button type="submit" className="btn">Use for this tab</button>
      </fieldset>
      {checking && <button type="button" className="text-link" onClick={() => check.current?.abort()}>Cancel test</button>}
    </form>}
    <p className="small">The configuration clears on reload or when you change ledgers. {custom
      ? "Custom requests go directly from your browser to the destination shown. Changing the URL clears the key."
      : "When you choose Explain, the key and reviewed evidence go through this app’s server to the chosen provider."}</p>
  </section>
}
