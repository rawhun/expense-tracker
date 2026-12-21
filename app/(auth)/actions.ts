"use server"

import { redirect } from "next/navigation"
import { cookies, headers } from "next/headers"
import { isAuthRetryableFetchError, type AuthError } from "@supabase/supabase-js"
import { createClient } from "@/lib/supabase/server"
import { canSignIn } from "@/lib/supabase/config"
import { authSiteOrigin, cookiePolicy, recoveryCookie, recoveryCookieOptions, recoveryMarker, validEmail, validNewPassword } from "@/lib/supabase/auth-policy"

const field = (form: FormData, name: string) => {
  const value = form.get(name)
  return typeof value === "string" ? value : ""
}

function notice(path: string, message: string): never {
  redirect(path + "?message=" + message)
}

function temporary(error: AuthError) {
  return isAuthRetryableFetchError(error) || (error.status ?? 0) >= 500
}

async function clearRecovery() {
  const [store, request] = await Promise.all([cookies(), headers()])
  store.set(recoveryCookie, "", {
    ...recoveryCookieOptions(cookiePolicy(request.get("host") || "", request.get("x-forwarded-proto")).secure),
    maxAge: 0,
  })
}

export async function login(form: FormData) {
  if (!canSignIn) redirect("/")
  await clearRecovery()
  const email = field(form, "email").trim()
  const password = field(form, "password")
  if (!validEmail(email) || !password || password.length > 256) notice("/login", "credentials")
  const db = await createClient()
  const { error } = await db.auth.signInWithPassword({
    email, password,
  })
  if (error) {
    const message = error.code === "email_not_confirmed"
      ? "confirm" : error.status === 429 ? "rate" : temporary(error) ? "unavailable" : "credentials"
    notice("/login", message)
  }
  redirect("/dashboard")
}

export async function signup(form: FormData) {
  if (!canSignIn) redirect("/")
  await clearRecovery()
  const email = field(form, "email").trim()
  const password = field(form, "password")
  const name = field(form, "name").trim()
  if (!validEmail(email) || !name || name.length > 80) notice("/register", "form")
  if (!validNewPassword(password)) notice("/register", "password")
  const site = authSiteOrigin()
  if (!site) notice("/register", "mail")
  const db = await createClient()
  const { error, data } = await db.auth.signUp({
    email, password, options: {
      data: { name },
      emailRedirectTo: new URL("/api/auth/callback", site).toString(),
    },
  })
  if (error) {
    const message = error.code === "email_address_not_authorized"
      ? "mail"
      : error.code === "over_email_send_rate_limit" || error.status === 429
        ? "rate" : temporary(error) ? "unavailable" : "signup"
    notice("/register", message)
  }
  if (data.session) redirect("/dashboard")
  notice("/login", "check-email")
}

export async function requestPasswordReset(form: FormData) {
  if (!canSignIn) redirect("/")
  const email = field(form, "email").trim()
  const site = authSiteOrigin()
  if (!site) notice("/forgot-password", "mail")
  if (!validEmail(email)) notice("/forgot-password", "form")
  await clearRecovery()
  const db = await createClient()
  const { error } = await db.auth.resetPasswordForEmail(email, {
    redirectTo: new URL("/api/auth/callback", site).toString(),
  })
  if (error?.status === 429) notice("/forgot-password", "rate")
  if (error && temporary(error)) notice("/forgot-password", "unavailable")
  // Generic response even on a provider rejection, to avoid using reset
  // as a registration oracle.
  notice("/forgot-password", "recovery-sent")
}

export async function resetPassword(form: FormData) {
  if (!canSignIn) redirect("/")
  const store = await cookies()
  const marker = store.get(recoveryCookie)?.value
  if (!marker || !/^[0-9a-f]{64}$/.test(marker)) notice("/forgot-password", "recovery-expired")
  const db = await createClient()
  const { data: { user }, error: userError } = await db.auth.getUser()
  if (userError && temporary(userError)) notice("/reset-password", "unavailable")
  const { data: { session } } = await db.auth.getSession()
  if (!user || !session || session.user.id !== user.id || marker !== await recoveryMarker(session.access_token)) {
    await clearRecovery()
    notice("/forgot-password", "recovery-expired")
  }
  const password = field(form, "password")
  if (!validNewPassword(password)) notice("/reset-password", "password")
  if (password !== field(form, "confirm")) notice("/reset-password", "mismatch")
  const { error } = await db.auth.updateUser({ password })
  if (error) notice("/reset-password", temporary(error) ? "unavailable" : error.status === 429 ? "rate" : "reset-failed")
  await clearRecovery()
  // Recovery has completed. End the recovery browser session and ask for
  // an ordinary sign-in using the new password.
  const { error: signOutError } = await db.auth.signOut({ scope: "local" })
  if (signOutError) redirect("/dashboard")
  notice("/login", "reset-success")
}

export async function logout() {
  if (!canSignIn) redirect("/")
  const db = await createClient()
  const { error } = await db.auth.signOut({ scope: "local" })
  if (error) throw new Error("Sign-out failed. Please retry.")
  await clearRecovery()
  notice("/login", "sign-out")
}
