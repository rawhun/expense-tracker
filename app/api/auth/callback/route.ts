import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { canSignIn } from "@/lib/supabase/config"

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url)
  const code = searchParams.get("code")
  if (code && canSignIn) {
    const client = await createClient()
    const { error } = await client.auth.exchangeCodeForSession(code)
    if (!error) return NextResponse.redirect(new URL("/dashboard", origin))
  }
  const url = new URL("/login", origin)
  url.searchParams.set("message", "This sign-in link could not be verified. Request a new link.")
  return NextResponse.redirect(url)
}
