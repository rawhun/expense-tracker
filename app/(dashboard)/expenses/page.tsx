import ExpensesClient from "./ExpensesClient"

type Query = { from?: string; until?: string; category?: string; search?: string }

export default async function ExpensesPage({ searchParams }: { searchParams: Promise<Query> }) {
  const params = await searchParams
  return <ExpensesClient key={JSON.stringify(params)} params={params}/>
}
