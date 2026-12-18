"use client"

import Link from "next/link"
import { useFormStatus } from "react-dom"
import { login, signup } from "./actions"

function Submit({ register }: { register: boolean }) {
  const { pending } = useFormStatus()
  return <button className="btn" type="submit" disabled={pending}>
    {pending ? "Please wait…" : register ? "Create account" : "Sign in"}
  </button>
}

export function AccountForm({ register = false, message }: { register?: boolean; message?: string }) {
  return <>
    <h1>{register ? "Create account" : "Sign in"}</h1>
    {typeof message === "string" && message && <p className="inline-note" role="status">{message}</p>}
    <p className="subtle">{register ? "Keep expenses and goals in sync across devices." : "Open your private ledger on this device."}</p>
    <form className="form-stack" action={register ? signup : login}>
      {register && <label className="field">Name
        <input name="name" autoComplete="name" required maxLength={80}/>
      </label>}
      <label className="field">Email
        <input name="email" type="email" autoComplete="email" required maxLength={254}/>
      </label>
      <label className="field">Password
        <input name="password" type="password" autoComplete={register ? "new-password" : "current-password"}
          minLength={register ? 8 : undefined} maxLength={256} required/>
      </label>
      {register && <p className="small">Use at least 8 characters. Local and sample records stay separate.</p>}
      <Submit register={register}/>
    </form>
    <p className="subtle">{register ? "Already have an account? " : "New to HabitCoach? "}
      <Link className="text-link" href={register ? "/login" : "/register"}>{register ? "Sign in" : "Create account"}</Link>
    </p>
  </>
}
