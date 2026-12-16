"use client"

import Link from "next/link"

export default function ErrorPage({ reset }: { reset: () => void }) {
  return <main className="status-page">
    <h1>Couldn’t open this page</h1>
    <div className="actions">
      <button className="btn" onClick={reset}>Retry</button>
      <Link className="btn secondary" href="/">Overview</Link>
    </div>
  </main>
}
