# HabitCoach

A Next.js web app for recording expenses, comparing spending, and tracking savings goals. Try it with the sample ledger, switch to browser-only storage, or connect Supabase for accounts. No API key is required to start.

## Run locally

Use Node.js 22.17 or newer and npm. From this directory:

```sh
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). Start on the demo to explore without creating an account.

## Five things to try

1. **Coach** → type `Spent ₹350`, then `tea, cigarettes and chips`. Enter 30, 220 and 100 in the draft. A split must balance before it can be saved. Or try `Tea 30, metro 80 yesterday via UPI`. The parser reuses the last category for a matching description.
2. Ask `What changed this month?` or `What are my spending habits over the last 90 days?`. Open a numbered source to inspect the underlying entries. An edit updates the calculation. No chat history is needed.
3. Ask `What if I spent 20% less on food delivery towards Japan?` in the demo. **Review** also lets you adjust the category, percentage and goal interactively. Neither simulation moves money or changes the ledger.
4. **Goals** → **New headphones** → **Replay celebration**. To trigger it yourself, make a goal for 100, save 99, then record the final 1. The [design breakdown](DESIGN.md) covers the palette, illustration and reduced-motion behavior.
5. **Use my own data** opens a separate ledger. **Expenses** can filter records and export the matching rows as CSV. **Settings** manages keys, exports a full JSON backup and restores it to an empty device ledger. Currency is selected before adding financial records and locked afterward; amounts are never silently converted or relabelled.

The demo uses session storage. A personal browser ledger uses local storage, shared by tabs in that browser profile on the same origin. These stores and exported JSON backups are **not encrypted vaults**. Clearing browser data or changing site domains can make the ledger unavailable. Export important entries first. Restore validates the file and requires an empty device ledger. Browser entries are not uploaded when you sign in.

## Review a payment alert

Open **Expenses → Payment text**, or paste a banking alert into the quick expense form. Try the built-in sample. The device looks for one completed outgoing payment, an explicit currency, an optional merchant, payment method and date. It skips security codes, failed or pending payments, incoming credits and ambiguous amounts. Unsupported message formats can be entered manually.

Check **Where did you pay?**, the category, amount, date and destination ledger before saving. The alert itself is never submitted to the ledger or to a model. A matching saved payment requires confirmation, and an existing draft ID cannot be inserted again. The parser is conservative, not proof that a transaction exists. Only enter real expenses in your own ledger; use the demo for fictional examples.

Native companions can open the first-party **/payments** page with a versioned fragment containing only a draft UUID, positive amount in integer minor units, explicit currency, and optional safe merchant, method and ISO date. The browser validates and removes the fragment before displaying the review. Nothing is saved automatically. The native apps are separate source projects; iPhone uses user-configured Shortcuts or manual sharing, while Android can offer an opt-in notification listener for selected payment apps.

## Coach and bring-your-own-key (BYOK)

Go to **Settings → Coach API key**. Choose OpenAI, Groq or **Custom provider or local model**, enter the model ID, and select **Use for this tab**. This checks the configuration locally. For custom connections you can also run an optional, billable **Test connection** on a fictional example. In **Coach**, ask a question, open **Preview what goes to…**, and choose **Explain** if you want a provider response. Each request can incur charges on the selected provider account. Forget the key in Settings, reload, switch ledgers or sign out to clear it.

- [Planning](lib/coach/query.ts) and [calendar filtering](lib/coach/window.ts) run over the current ledger. English questions can combine a merchant or category with a payment method, tags, weekdays, named dates, explicit ISO date ranges (e.g. 2026-01-01 to 2026-01-07), and periods. Ambiguous ranges require clarification. A week starts Monday. The current month compares with the same elapsed days in the previous month. The last N days includes today. The last N months means N complete calendar months.
- [Evidence](lib/coach/evidence.ts) is regenerated from current records. Amounts use integer hundredths. Source links are kept locally, and aggregates are calculated **before** the 20-candidate cap. The [scenario engine](lib/coach/scenario.ts) handles explicit reductions and named targets. Missing matches, ambiguous comparisons and unsupported date ranges can require rephrasing.
- [Ranking](lib/coach/rank.ts) uses BM25 with weighted synonym expansion. OpenAI can add a 256-dimensional [text-embedding-3-small](https://developers.openai.com/api/docs/guides/embeddings) request. Reciprocal rank fusion combines keyword and cosine rankings. A diversity pass keeps the exact calculation and chooses up to five additional facts for generation. There is no persistent vector database or cross-user index.
- [Generation](lib/coach/generate.ts) requests structured output from [OpenAI Responses](https://developers.openai.com/api/docs/guides/structured-outputs) with `gpt-4.1-mini` and `store: false`, or [Groq](https://console.groq.com/docs/structured-outputs) with `openai/gpt-oss-20b`. Groq uses keyword retrieval. An unavailable embedding service can fall back to keyword ranking within OpenAI. There is no provider switching.
- [The API](app/api/coach/route.ts) accepts bounded same-origin JSON, uses fixed HTTPS destinations and doesn't write to the database. Requests have deadlines and a generation token limit; provider responses are capped at 256 KiB. Unknown citations, duplicated references and numeric tokens absent from the cited facts are rejected, as are truncated or refused responses. These checks cannot guarantee every interpretation is correct. The local result and its records remain inspectable if generation fails.

### Custom endpoints

Custom providers run directly in the browser. Select OpenAI-compatible chat, OpenAI Responses, Anthropic Messages, Gemini generateContent or Ollama chat. Provide the base URL (e.g. `https://gateway.example/v1`) or enable **Use this exact URL** for a full path. Choose Bearer, x-api-key, api-key, x-goog-api-key, or no authentication. Only HTTPS or local loopback HTTP is accepted. A URL change clears the key. Review the displayed destination, especially for gateways. Never use a provider key on a host you don’t trust.

The endpoint must allow browser access (CORS) from your HabitCoach origin, accept the selected protocol (including its generation token limit) and return a non-streaming JSON answer with `insight`, `nextStep` and `citations`. Custom providers use local keyword ranking before the request. Only the six or fewer previewed passages are sent to the endpoint. Provider-side errors never trigger a retry on another host. On a phone, localhost means the phone itself.

**Privacy:** the key is kept in a React ref, not in the database, browser storage or a URL. For built-in providers, an explicit explanation sends the key as a bearer credential through this app’s server with the question and selected evidence. Custom endpoints receive the request directly using the selected authentication mode. The key is used only for the chosen provider. Local notes, profile fields, raw IDs and auth cookies aren't part of the request. Labels, goal names, dates and amounts can still be sensitive. Redaction is best-effort. Review the preview and trust the host before using a key. The provider's own retention terms apply. Never put a provider key in a public environment variable, repository or question.

## Optional Supabase sync

For a new empty Supabase project, run [fresh-install.sql](supabase/fresh-install.sql) once. It provisions only the three tables used by the app, indexes and ownership policies. The migrations folder is historical. Do not mix the two installation paths or reapply them to the live database. Enable email/password auth, set your site URL and allow the callback `https://your-host/api/auth/callback` (or localhost in development).

Copy [.env.example](.env.example) to `.env.local` and set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (or `NEXT_PUBLIC_SUPABASE_ANON_KEY` for legacy projects) and `NEXT_PUBLIC_SITE_URL` to your site’s origin. Use a publishable/anon key only. Restart or rebuild after changes. On Vercel, set these in project settings before rebuilding. With the first two variables absent, the app runs in demo and browser-only modes.

Keep email confirmation enabled. Supabase's [default email sender](https://supabase.com/docs/guides/auth/auth-smtp) is intended for limited testing with addresses on the project team. Configure custom SMTP or a Send Email hook before offering signup and password recovery to the public. The [production checklist](PRODUCTION.md) contains setup and release steps. No provider credentials belong in the repository.

The [ledger endpoint](app/api/ledger/route.ts) verifies the signed-in user, scopes operations to that user, and uses existing row-level policies. A split is inserted in one statement. Client-generated IDs prevent a lost response from duplicating a retried purchase. Edits and deletes check the record originally displayed and reject stale changes. Account mode refreshes on focus and while visible; if the latest write cannot be confirmed, sync must be refreshed before retrying. The budget is in user metadata. The app records current goal balances, not a history of deposits. It does not access bank accounts.

The web manifest and local icons support browser-dependent home-screen installation. The site needs a network connection; no service worker caches private account data.

## Verify

```sh
npm run lint
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

The normal browser suite uses a production build **without** Supabase env vars. It starts a local server on port 3847 and exercises phone and desktop, including axe checks. To use installed Chrome set `PW_CHANNEL=chrome`. Provider and key tests use mock responses and synthetic credentials.

The account integration test uses a local fixture, separate from the normal build. Stop other Next servers for this checkout first. The final build below restores the ordinary configuration.

```sh
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:3898 NEXT_PUBLIC_SUPABASE_ANON_KEY=local-fixture NEXT_PUBLIC_SITE_URL=http://127.0.0.1:3848 npm run build
npm run test:e2e -- --config=playwright.account.config.ts
npm run build
npm run start
```

Deploy as a Next.js project from the repository root. The API routes require a server runtime, so do not use a static export.
