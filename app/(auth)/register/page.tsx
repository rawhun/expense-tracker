import { AccountForm } from "../AccountForm"

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ message?: string }> }) {
  return <AccountForm register message={(await searchParams).message}/>
}
