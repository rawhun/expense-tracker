import { createServerClient } from "@supabase/ssr"
import { NextResponse, type NextRequest } from "next/server"
import { supabaseURL, supabaseKey } from "./config"

// Public pages contain only the app shell. Private data is authenticated and
// read inside the ledger route, where Supabase can also refresh cookies.
export async function updateSession(request: NextRequest) {
  if (!supabaseURL || !supabaseKey) return NextResponse.next()
  let response = NextResponse.next({ request })
  const supabase = createServerClient(supabaseURL, supabaseKey, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(items) {
        for (const { name, value } of items) request.cookies.set(name, value)
        response = NextResponse.next({ request })
        for (const { name, value, options } of items) response.cookies.set(name, value, options)
      },
    },
  })
  const { data: { user } } = await supabase.auth.getUser()
  if (user) {
    const redirect = NextResponse.redirect(new URL("/dashboard", request.url))
    for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie)
    return redirect
  }
  return response
}
