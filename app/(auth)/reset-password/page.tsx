import { cookies } from "next/headers"
import { redirect } from "next/navigation"
import { canSignIn } from "@/lib/supabase/config"
import { recoveryCookie } from "@/lib/supabase/auth-policy"
import { RecoveryForm } from "../RecoveryForm"

export const dynamic = "force-dynamic"

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ message?: string }> }) {
  if (canSignIn && !(await cookies()).has(recoveryCookie)) redirect("/forgot-password?message=recovery-expired")
  return <RecoveryForm reset message={(await searchParams).message}/>
}
