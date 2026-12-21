import Link from "next/link"
import { Brand } from "@/components/Brand"

export default function NotFound() {
  return <main className="status-page">
    <Brand/>
    <h1>Page not found</h1>
    <p className="subtle">This page may have moved. Your saved records have not changed.</p>
    <Link href="/" className="btn">Return to overview</Link>
  </main>
}
