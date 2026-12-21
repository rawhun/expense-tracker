// Loopback-only Supabase contract fixture. The app still uses the real SSR client.
// No production credentials, project URLs or network accounts are needed.
import { createServer } from "node:http"
import { randomUUID, createHash } from "node:crypto"

const user = { id: randomUUID(), email: "tester@example.test", user_metadata: {}, app_metadata: {}, aud: "authenticated" }
const db = { users: [], expenses: [], goals: [] }
let password = "fixture-only"
let recoveryChallenge = ""
let unavailable = false
const server = createServer(async (request, response) => {
  const { pathname, searchParams } = new URL(request.url, "http://127.0.0.1:3898")
  function reply(status, data) {
    response.writeHead(status, { "Content-Type": "application/json" })
    response.end(JSON.stringify(data))
  }
  let input = ""
  for await (const chunk of request) input += chunk
  const body = input ? JSON.parse(input) : {}
  if (pathname === "/fixture/unavailable" && request.method === "POST") {
    unavailable = Boolean(body.enabled)
    return reply(200, { ok: true })
  }
  if (pathname === "/auth/v1/recover") {
    recoveryChallenge = body.code_challenge
    return reply(200, {})
  }
  if (pathname === "/auth/v1/token" && searchParams.get("grant_type") === "pkce") {
    const challenge = createHash("sha256").update(body.code_verifier || "").digest("base64url")
    if (!recoveryChallenge || challenge !== recoveryChallenge || body.auth_code !== "synthetic-recovery-code") {
      return reply(400, { message: "Invalid recovery code" })
    }
    recoveryChallenge = ""
    return reply(200, { access_token: "fixture-recovery-token", refresh_token: "fixture-refresh", expires_in: 3600, token_type: "bearer", user })
  }
  if (pathname === "/auth/v1/token" && body.email === user.email && body.password === password) {
    return reply(200, { access_token: "fixture-token", refresh_token: "fixture-refresh", expires_in: 3600, token_type: "bearer", user })
  }
  if (pathname === "/auth/v1/token") return reply(400, { code: "invalid_credentials", msg: "Invalid credentials" })
  if (!["Bearer fixture-token", "Bearer fixture-recovery-token"].includes(request.headers.authorization)) return reply(401, { message: "Fixture requires login" })
  if (pathname === "/auth/v1/logout") return reply(204, null)
  if (pathname === "/auth/v1/user") {
    if (unavailable) return reply(503, { message: "Fixture service unavailable" })
    if (request.method === "PUT") {
      Object.assign(user.user_metadata, body.data)
      if (typeof body.password === "string") password = body.password
    }
    return reply(200, user)
  }
  const table = pathname.replace("/rest/v1/", "")
  if (!Object.hasOwn(db, table)) return reply(404, { message: "Unknown table" })
  const key = table === "users" ? "id" : "user_id"
  const rows = db[table]
  const filter = row => [...searchParams].every(([field, expression]) => {
    if (expression === "is.null") return row[field] == null
    return !expression.startsWith("eq.") || String(row[field]) === expression.slice(3)
  })
  const single = request.headers.accept?.includes("vnd.pgrst.object")
  const result = data => reply(200, single ? data[0] : data)
  if (request.method === "POST") {
    const items = Array.isArray(body) ? body : [body]
    if (!items.every(row => row[key] === user.id)) return reply(403, { message: "Missing owner" })
    if (items.some(item => rows.some(row => item.id === row.id))) return reply(409, { code: "23505" })
    rows.push(...items)
    return result(items)
  }
  if (searchParams.get(key) !== "eq." + user.id) return reply(403, { message: "Missing owner filter" })
  const matched = rows.filter(filter)
  if (request.method === "GET") {
    const start = Number(searchParams.get("offset") || 0)
    const limit = Number(searchParams.get("limit") || 1000)
    return result(matched.slice(start, start + limit))
  }
  if (request.method === "PATCH") matched.forEach(row => Object.assign(row, body))
  if (request.method === "DELETE") db[table] = rows.filter(row => !filter(row))
  return result(matched)
})
server.listen(3898, "127.0.0.1", () => console.log("Test fixture ready"))
