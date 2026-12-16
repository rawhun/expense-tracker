import Link from "next/link"

export function Brand() {
  return <Link href="/" className="wordmark" aria-label="HabitCoach home">
    <span className="brand-symbol" aria-hidden="true"/>
    HabitCoach
  </Link>
}
