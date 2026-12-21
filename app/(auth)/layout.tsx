import Link from "next/link"
import { Brand } from "@/components/Brand"
import { canSignIn } from "@/lib/supabase/config"

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return <main className="auth">
    <Brand/>
    <section className="panel auth-body">
      {canSignIn ? children : <>
        <h1>Local mode</h1>
        <p>Account sync isn’t configured here. Your ledger is stored in this browser.</p>
        <Link href="/" className="btn">Open overview</Link>
      </>}
    </section>
    {canSignIn && <Link href="/" className="text-link">Back to overview</Link>}
  </main>
}
