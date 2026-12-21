# HabitCoach release checklist

This is a release candidate for a personal spending ledger. The code and automated checks are designed for production, but deployment, accounts and native OS integrations have separate operational requirements. The app does not accept payments or manage bank accounts.

## Verified by the application

- Account ledger operations require a verified Supabase session, owner-scoped row-level policies and matching record IDs. Account reads and auth responses are not publicly cached.
- The ledger validates amounts in integer minor units, prevents currency relabelling while records exist, and checks record versions on edits and deletes. Budget and profile changes are separate operations; changing currency across concurrent writes is not a database transaction.
- Device and account records stay separate. Signed-out users start with their device ledger, which is empty on first use. Backups export JSON and restore only into an empty device ledger; no automatic cloud uploads, overwrites or data deletion.
- Connection loss is surfaced to the user. Unknown write outcomes require refresh before more writes. No silent retry or fallback to device storage on account failure.
- Raw bank messages are parsed on-device. Native handoffs contain only a review draft; the server does not see the fragment. Explicit review and save are required.
- AI calls require deliberate approval, support bounded requests/responses and reject mismatched citations, refused or truncated answers. Interpretations still need human judgment. Keys are tab-memory only.
- A web manifest and icons support browser-specific standalone installation. The app does not service-worker-cache account data or promise offline account writes.

## Before public signup: email sender

The currently connected free Supabase email sender is restricted to project-team addresses. Do not disable verification to work around it. Complete these steps when a verified sender is available:

1. Choose an email provider and a domain you control. Configure its sending domain and required DNS authentication (DKIM, SPF and DMARC). Keep auth email separate from marketing.
2. Obtain the SMTP hostname, port, username and password from your provider. Use the approved encrypted SMTP connection settings. Do not put credentials in the repository, browser or chat.
3. Open the **habit-coach-db** Supabase project from the [Vercel project](https://vercel.com/portfolio-0181/habit-coach), then Authentication → Email/SMTP settings. Enable custom SMTP, enter the provider details and a verified From address.
4. Keep email confirmation and password recovery enabled. Keep the site URL as `https://habit-coach-eosin.vercel.app` and the allowed PKCE redirect as `https://habit-coach-eosin.vercel.app/api/auth/callback`. Verify and document mail rate limits, delivery/bounce handling and sender credentials.
5. Test signup, confirmation, login, reset-password and logout with two controlled test addresses. Click links in the browser where you requested them; PKCE is bound to that browser. Check that accounts can never read each other's records.
6. Once delivery is verified, set `NEXT_PUBLIC_AUTH_EMAIL_READY=true` in Vercel and redeploy to remove the test-address notice. This flag only controls the notice; it does not change Supabase's mail policy or verification.

[Supabase SMTP setup and requirements](https://supabase.com/docs/guides/auth/auth-smtp) · [Auth redirect settings](https://supabase.com/docs/guides/auth/redirect-urls)

## Release gate

- Run CI, dependency audit, lint, typecheck, unit tests, Next production build, desktop and mobile Playwright and the local Supabase account fixture. No production user data, API keys or billable AI calls belong in automated tests.
- Test SwiftUI on an iPhone running iOS 17+ with a user-configured Shortcut. Test Android manual share/paste and optional notification capture on supported real devices, permission denial/revocation, duplicate events, process death, lock screen and app/browser handoff. No signed release binary or store review is implied by source delivery.
- Set a real support/privacy contact and an account deletion procedure. Review retention, consent, deployment logs, data rights, distribution and provider terms for the jurisdictions and stores in which the app will be offered. The in-app data-handling notice describes actual behavior but does not substitute for the operator's legal/privacy review.
- Configure backup/restore procedures for the Supabase plan, database health monitoring, usage limits and incident response. Validate RLS with separate test users whenever SQL changes. Keep admin/service-role credentials off the client. Document how to rotate credentials.
- After CI succeeds, verify production's login, password-recovery form, payment review, duplicate protection, mobile layout and model configuration without real financial records. Deploy the same commit to Vercel; check its deployment status. Protect the default branch with required checks when available.

## Rollback

Web releases are reversible using an earlier successful Git-backed deployment in Vercel. Keep database changes additive and reviewed separately. Do not roll back a user's ledger to resolve a UI regression. Export a copy before any destructive data maintenance.
