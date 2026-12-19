"use server"

import { redirect } from "next/navigation"
import { createClient } from "@/lib/supabase/server"
import { canSignIn } from "@/lib/supabase/config"

export async function login(form: FormData) {
  if (!canSignIn) redirect("/")
  const db = await createClient()
  const { error } = await db.auth.signInWithPassword({
    email: String(form.get("email") || "").trim(),
    password: String(form.get("password") || ""),
  })
  if (error) {
    const message = error.code === "email_not_confirmed"
      ? "Check your inbox and confirm your email before signing in."
      : "Could not sign in. Check your email and password."
    redirect("/login?message=" + encodeURIComponent(message))
  }
  redirect("/dashboard")
}

export async function signup(form: FormData) {
  if (!canSignIn) redirect("/")
  const email = String(form.get("email") || "").trim()
  const password = String(form.get("password") || "")
  const name = String(form.get("name") || "").trim()
  if (!email || !name || name.length > 80 || password.length < 8 || password.length > 256) {
    redirect("/register?message=" + encodeURIComponent("Enter your name, email and a password of at least eight characters."))
  }
  const db = await createClient()
  const site = process.env.NEXT_PUBLIC_SITE_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? "https://" + process.env.VERCEL_PROJECT_PRODUCTION_URL : undefined)
  const { error, data } = await db.auth.signUp({
    email, password, options: {
      data: { name },
      emailRedirectTo: site ? new URL("/api/auth/callback", site).toString() : undefined,
    },
  })
  if (error) {
    const message = error.code === "email_address_not_authorized"
      ? "Email delivery is limited to project-team addresses until custom email delivery is configured."
      : error.code === "over_email_send_rate_limit" || error.status === 429
        ? "Too many signup emails. Please wait and try again later."
        : "Could not create the account. Check your email and password and retry."
    redirect("/register?message=" + encodeURIComponent(message))
  }
  if (data.session) redirect("/dashboard")
  redirect("/login?message=" + encodeURIComponent("Check your email to finish creating your account."))
}

export async function logout() {
  if (!canSignIn) redirect("/")
  const db = await createClient()
  const { error } = await db.auth.signOut({ scope: "local" })
  if (error) throw new Error("Sign-out failed. Please retry.")
  redirect("/login")
}
