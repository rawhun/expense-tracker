"use client"

import Link from "next/link"
import { useFormStatus } from "react-dom"
import { authNotice } from "@/lib/supabase/auth-policy"
import { publicEmailReady } from "@/lib/supabase/config"
import { requestPasswordReset, resetPassword } from "./actions"

function Submit({ reset }: { reset: boolean }) {
  const { pending } = useFormStatus()
  return <button type="submit" className="btn" disabled={pending}>
    {pending ? "Please wait…" : reset ? "Update password" : "Send reset link"}
  </button>
}

export function RecoveryForm({ reset = false, message }: { reset?: boolean; message?: string }) {
  const status = authNotice(message)
  return <>
    <h1>{reset ? "Choose a new password" : "Reset your password"}</h1>
    {status && <p className="inline-note" role="status">{status}</p>}
    <p className="subtle">{reset ? "Keep your private ledger secure with a password you don’t use anywhere else." :
      "Enter your account email address. If a reset link is sent, open it in this browser."}</p>
    {!reset && !publicEmailReady && <p className="inline-note">Reset emails are currently limited to approved test addresses.</p>}
    <form className="form-stack" action={reset ? resetPassword : requestPasswordReset}>
      {reset ? <>
        <label className="field">New password
          <input name="password" type="password" autoComplete="new-password" minLength={12} maxLength={72} required/>
        </label>
        <label className="field">Confirm new password
          <input name="confirm" type="password" autoComplete="new-password" minLength={12} maxLength={72} required/>
        </label>
        <p className="small">At least 12 characters. A unique passphrase or password manager is recommended.</p>
      </> : <label className="field">Email
        <input name="email" type="email" required autoComplete="email" maxLength={254}/>
      </label>}
      <Submit reset={reset}/>
    </form>
    <Link className="text-link" href={reset ? "/forgot-password" : "/login"}>
      {reset ? "Request a new reset link" : "Back to sign in"}
    </Link>
  </>
}
