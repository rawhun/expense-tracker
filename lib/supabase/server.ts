import { createServerClient } from "@supabase/ssr"
import { cookies, headers } from "next/headers"
import { supabaseURL, supabaseKey } from "./config"
import { cookiePolicy } from "./auth-policy"

export async function createClient() {
  if (!supabaseURL || !supabaseKey) throw new Error("Account sync is unavailable.")
  const [cookieStore, requestHeaders] = await Promise.all([cookies(), headers()])
  return createServerClient(supabaseURL, supabaseKey, {
    // This app uses the Supabase SDK exclusively on the server. Browser
    // JavaScript does not need access to the session or PKCE verifier.
    cookieOptions: cookiePolicy(requestHeaders.get("host") || "", requestHeaders.get("x-forwarded-proto")),
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll(items) {
        for (const { name, value, options } of items) cookieStore.set(name, value, options)
      },
    },
  })
}
