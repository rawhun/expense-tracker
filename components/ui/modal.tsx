"use client"

import { useState } from "react"
import { Dialog } from "@base-ui/react/dialog"
import { X } from "lucide-react"

export function Modal({ title, description, busy, close, children }: {
  title: string
  description?: string
  busy: boolean
  close: () => void
  children: React.ReactNode
}) {
  return <Dialog.Root open onOpenChange={value => { if (!value && !busy) close() }}>
    <Dialog.Portal>
      <Dialog.Backdrop className="modal-backdrop" />
      <Dialog.Popup className="editor-dialog">
        <header>
          <Dialog.Title className="dialog-title">{title}</Dialog.Title>
          {description && <Dialog.Description className="subtle">{description}</Dialog.Description>}
        </header>
        {children}
        <Dialog.Close className="icon-btn modal-close" aria-label="Close" disabled={busy}><X size={18}/></Dialog.Close>
      </Dialog.Popup>
    </Dialog.Portal>
  </Dialog.Root>
}

export function useSubmit() {
  const [error, setError] = useState("")
  async function run(fn: () => Promise<void>) {
    setError("")
    try { await fn() } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save. Try again.")
    }
  }
  return { run, error, setError }
}

export function FormError({ error }: { error: string }) {
  return error ? <p role="alert" className="error-copy"
    ref={node => { node?.scrollIntoView({ block: "nearest" }) }}>{error}</p> : null
}

export function Confirm({ title, description, action = "Delete", close, busy, confirm, destructive = true }: {
  title: string
  description: string
  action?: string
  close: () => void
  busy: boolean
  confirm: () => Promise<void>
  destructive?: boolean
}) {
  const { error, run } = useSubmit()
  return <Modal title={title} description={description} busy={busy} close={close}>
    <FormError error={error} />
    <div className="form-actions">
      <button type="button" className="btn secondary" onClick={close} disabled={busy}>Cancel</button>
      <button type="button" className={"btn" + (destructive ? " danger" : "")} disabled={busy} onClick={() => run(confirm)}>{action}</button>
    </div>
  </Modal>
}
