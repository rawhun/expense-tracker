import { createServerClient } from "@supabase/ssr"
import { cookies } from "next/headers"
import { supabaseURL, supabaseKey } from "./config"

export async function createClient() {
  if (!supabaseURL || !supabaseKey) throw new Error("Account sync is unavailable.")
  const cookieStore = await cookies()
  return createServerClient(supabaseURL, supabaseKey, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll(items) {
        for (const { name, value, options } of items) cookieStore.set(name, value, options)
      },
    },
  })
}
