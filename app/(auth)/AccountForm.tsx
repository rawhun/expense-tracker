"use client"

import Link from "next/link"
import { useFormStatus } from "react-dom"
import { login, signup } from "./actions"
import { authNotice } from "@/lib/supabase/auth-policy"
import { publicEmailReady } from "@/lib/supabase/config"

function Submit({ register }: { register: boolean }) {
  const { pending } = useFormStatus()
  return <button className="btn" type="submit" disabled={pending}>
    {pending ? "Please wait…" : register ? "Create account" : "Sign in"}
  </button>
}

export function AccountForm({ register = false, message }: { register?: boolean; message?: string }) {
  const status = authNotice(message)
  return <>
    <h1>{register ? "Create account" : "Sign in"}</h1>
    {status && <p className="inline-note" role="status">{status}</p>}
    <p className="subtle">{register ? "Keep expenses and goals in sync across devices." : "Open your private ledger on this device."}</p>
    {register && !publicEmailReady && <p className="inline-note">Signup is limited to approved test addresses. You can still track spending on this device without an account.</p>}
    <form className="form-stack" action={register ? signup : login}>
      {register && <label className="field">Name
        <input name="name" autoComplete="name" required maxLength={80}/>
      </label>}
      <label className="field">Email
        <input name="email" type="email" autoComplete="email" required maxLength={254}/>
      </label>
      <label className="field">Password
        <input name="password" type="password" autoComplete={register ? "new-password" : "current-password"}
          minLength={register ? 12 : undefined} maxLength={256} required/>
      </label>
      {register ? <p className="small">Choose a unique password of at least 12 characters. Local and sample records stay separate.</p>
        : <Link className="text-link" href="/forgot-password">Forgot your password?</Link>}
      <Submit register={register}/>
    </form>
    <p className="subtle">{register ? "Already have an account? " : "New to HabitCoach? "}
      <Link className="text-link" href={register ? "/login" : "/register"}>{register ? "Sign in" : "Create account"}</Link>
    </p>
  </>
}
