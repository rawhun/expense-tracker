import { createServerClient } from "@supabase/ssr"
import { NextResponse, type NextRequest } from "next/server"
import { supabaseURL, supabaseKey } from "./config"
import { cookiePolicy, privateHeaders } from "./auth-policy"

// Public pages contain only the app shell. Private data is authenticated and
// read inside the ledger route, where Supabase can also refresh cookies.
export async function updateSession(request: NextRequest) {
  const noStore = (response: NextResponse) => {
    for (const [name, value] of Object.entries(privateHeaders)) response.headers.set(name, value)
    return response
  }
  if (!supabaseURL || !supabaseKey || request.method !== "GET") return noStore(NextResponse.next())
  let response = NextResponse.next({ request })
  const supabase = createServerClient(supabaseURL, supabaseKey, {
    cookieOptions: cookiePolicy(request.headers.get("host") || request.nextUrl.host,
      request.headers.get("x-forwarded-proto") || request.nextUrl.protocol),
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(items, cacheHeaders) {
        for (const { name, value } of items) request.cookies.set(name, value)
        response = NextResponse.next({ request })
        for (const { name, value, options } of items) response.cookies.set(name, value, options)
        for (const [name, value] of Object.entries(cacheHeaders)) response.headers.set(name, value)
      },
    },
  })
  const { data: { user } } = await supabase.auth.getUser()
  if (user) {
    const redirect = NextResponse.redirect(new URL("/dashboard", request.url))
    for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie)
    return noStore(redirect)
  }
  return noStore(response)
}
