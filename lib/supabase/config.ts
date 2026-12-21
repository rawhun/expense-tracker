export const supabaseURL = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()
export const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ||
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim()
export const canSignIn = !!(supabaseURL && supabaseKey)
// Informational only. Verification is always enforced by the auth service.
export const publicEmailReady = process.env.NEXT_PUBLIC_AUTH_EMAIL_READY === "true"
