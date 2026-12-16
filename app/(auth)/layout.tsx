import Link from "next/link"
import { Brand } from "@/components/Brand"
import { canSignIn } from "@/lib/supabase/config"

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return <main className="auth">
    <Brand/>
    <section className="panel auth-body">
      {canSignIn ? children : <>
        <h1>Local mode</h1>
        <p>Account sync isn’t configured here. You can keep a ledger in this browser or try the sample data.</p>
        <Link href="/" className="btn">Open overview</Link>
      </>}
    </section>
    {canSignIn && <Link href="/" className="text-link">Back to overview</Link>}
  </main>
}
