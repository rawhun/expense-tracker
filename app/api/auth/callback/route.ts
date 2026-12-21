import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { canSignIn } from "@/lib/supabase/config"
import { authSiteOrigin, cookiePolicy, privateHeaders, recoveryCookie, recoveryCookieOptions, recoveryMarker } from "@/lib/supabase/auth-policy"

export const dynamic = "force-dynamic"

export async function GET(request: Request) {
  const url = new URL(request.url)
  const { searchParams } = url
  const origin = authSiteOrigin() || url.origin
  const respond = (path: string) => {
    const result = NextResponse.redirect(new URL(path, origin), { headers: privateHeaders })
    result.cookies.set(recoveryCookie, "", { ...recoveryCookieOptions(cookiePolicy(url.host, url.protocol).secure), maxAge: 0 })
    return result
  }
  const code = searchParams.get("code")
  const flowId = searchParams.get("sb_flow_id")
  if (code && code.length <= 256 && (!flowId || /^[a-zA-Z0-9_-]{8,64}$/.test(flowId)) && canSignIn) {
    const client = await createClient()
    const { error, data } = await client.auth.exchangeCodeForSession(code, flowId ? { flowId } : undefined)
    if (!error && data.user && data.session) {
      // The current SDK supplies redirectType at runtime (derived from its
      // PKCE verifier), though AuthTokenResponse omits the field in its type.
      if ("redirectType" in data && data.redirectType === "recovery") {
        const response = respond("/reset-password")
        response.cookies.set(recoveryCookie, await recoveryMarker(data.session.access_token),
          recoveryCookieOptions(cookiePolicy(new URL(origin).host, new URL(origin).protocol).secure))
        return response
      }
      return respond("/dashboard")
    }
  }
  return respond("/login?message=invalid-link")
}
