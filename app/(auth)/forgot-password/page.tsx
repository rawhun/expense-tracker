import { RecoveryForm } from "../RecoveryForm"

export const dynamic = "force-dynamic"

export default async function ForgotPasswordPage({ searchParams }: { searchParams: Promise<{ message?: string }> }) {
  return <RecoveryForm message={(await searchParams).message}/>
}
