// All redirects target a fixed app path. Never use a request-supplied hostname
// for a password email or trust a user-provided destination after login.
export function authSiteOrigin(): string | null {
  const value = process.env.NEXT_PUBLIC_SITE_URL?.trim() || (process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? "https://" + process.env.VERCEL_PROJECT_PRODUCTION_URL : "")
  try {
    const url = new URL(value)
    if (url.username || url.password || url.pathname !== "/" || url.search || url.hash) return null
    if (url.protocol !== "https:" && !(url.protocol === "http:" && loopback(url.host))) return null
    return url.origin
  } catch { return null }
}

export function loopback(host: string): boolean {
  return /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(host)
}

export function cookiePolicy(host: string, protocol?: string | null) {
  return {
    httpOnly: true,
    // Only plain-HTTP development on loopback may omit Secure.
    secure: protocol === "https:" || protocol === "https" || !loopback(host),
    sameSite: "lax" as const,
    path: "/",
  }
}

export const privateHeaders = {
  "Cache-Control": "private, no-store, max-age=0, must-revalidate",
  "Pragma": "no-cache",
  "Expires": "0",
  "Referrer-Policy": "no-referrer",
}

export const recoveryCookie = "hc-password-recovery"

export const recoveryCookieOptions = (secure: boolean) => ({
  secure, httpOnly: true, sameSite: "lax" as const, path: "/", maxAge: 15 * 60,
})

// The marker is bound to the server-held session token rather than merely a
// public user ID. A client script cannot fabricate it from a profile value.
export async function recoveryMarker(accessToken: string) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("habitcoach-recovery:" + accessToken))
  return Array.from(new Uint8Array(bytes), n => n.toString(16).padStart(2, "0")).join("")
}

export function authNotice(value: unknown): string | undefined {
  const messages = {
    credentials: "Couldn’t sign in. Check your email and password.",
    confirm: "Check your inbox and confirm your email before signing in.",
    "check-email": "Check your email to finish creating your account. Open the link in the browser where you signed up.",
    rate: "Too many requests. Please wait and try again later.",
    form: "Check your details and use a password of at least 12 characters.",
    password: "Use at least 12 characters (up to 72 UTF-8 bytes). A unique passphrase is recommended.",
    signup: "Couldn’t create the account. Check the details and try again.",
    mail: "Account email delivery is unavailable. Contact the site operator.",
    unavailable: "Account service is temporarily unavailable. Please try again.",
    "invalid-link": "This link could not be verified. Open it in the browser that requested it, or request a new link.",
    "recovery-sent": "If that address has an account, you’ll receive a reset link. Open the link in this browser.",
    "recovery-expired": "Your reset session has expired. Request a new password reset link.",
    mismatch: "The passwords do not match.",
    "reset-failed": "Couldn’t update the password. Choose a different password or request a fresh reset link.",
    "reset-success": "Password updated. Sign in with your new password.",
    "sign-out": "You are signed out.",
  } as const
  return typeof value === "string" && Object.hasOwn(messages, value)
    ? messages[value as keyof typeof messages] : undefined
}

export function validNewPassword(password: string) {
  // The Auth service currently uses bcrypt. Reject overlong byte sequences
  // rather than let distinct passwords share a truncated hash.
  return Array.from(password).length >= 12 && new TextEncoder().encode(password).length <= 72
}

export function validEmail(email: string) {
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
}
