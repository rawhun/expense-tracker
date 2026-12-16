import GoalsClient from "./GoalsClient"

export default async function GoalsPage({ searchParams }: { searchParams: Promise<{ new?: string }> }) {
  return <GoalsClient create={(await searchParams).new === "1"}/>
}
