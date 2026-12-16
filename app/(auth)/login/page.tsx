import { AccountForm } from "../AccountForm"

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ message?: string }> }) {
  return <AccountForm message={(await searchParams).message} />
}
