# NORTHSTAR 5.0.5 Worker (`northstar-505`)

A separate Cloudflare Worker for NORTHSTAR 5.0.5 (owner decision, Addendum §4). It is **not** the frozen 4.4
`northstar-bridge` Worker (repository root `wrangler.jsonc`) and shares no configuration, credential or route with it.

**Deployment is not authorized.** Everything here runs in the local Cloudflare runtime (workerd) only.

| What | Where |
|---|---|
| Entry point and routing | `src/index.ts` |
| Owner sign-in (PBKDF2 passphrase hash, hashed session tokens) | `src/owner-auth.ts` |
| Rate limits (D1 fixed windows) | `src/rate-limit.ts` |
| Audit log (no secrets; client is an HMAC tag) | `src/audit.ts` |
| Durable Canvas BFF sessions (hashed keys, sealed tokens) | `src/d1-session-store.ts` |
| The existing Canvas BFF, mounted unchanged | `src/bff.ts` → `apps/web/server/bff` |
| AI service: the only code that may call a model; closed until every strict-$0 gate holds | `src/ai.ts` |
| AI routes (owner only) and model qualification cases | `src/ai-routes.ts`, `src/model-qualification.ts` |
| Database schema | `migrations/0001_initial.sql`, `migrations/0002_ai_usage.sql` (AI usage ledger, no content) |
| Owner passphrase hash tool | `scripts/hash-passphrase.mjs` (`npm run owner:hash`) |
| Owner-run live model qualification (needs Stage B of the deployment guide) | `scripts/model-qualification.mjs` |

Deployment, when authorized: `docs/5.0.5/LIVE-VERIFICATION-AND-DEPLOYMENT-GUIDE-5.0.5.md`. Security review: `docs/5.0.5/SECURITY-AND-PRIVACY-REVIEW-5.0.5.md`.

## Local qualification

```
cd apps/web && npm ci && npm run build      # the app the Worker serves
cd ../worker && npm ci
npm run typecheck
npm run build                               # wrangler deploy --dry-run: bundles and validates, uploads nothing
npm test                                    # the Worker in the local runtime with a local D1 database
cd ../web && npx playwright test -c playwright.worker.config.mjs   # browser journeys J99–J103 and J108
```

`apps/web/scripts/qualify.sh` runs all of these.

## Secrets

Never in a file in the repository, never in chat:

- `NORTHSTAR_OWNER_PASSPHRASE_HASH`
- `NORTHSTAR_BFF_SECRET`
- `NORTHSTAR_CANVAS_CLIENT_SECRET` (only after NSX-027)

Locally they go in `.dev.vars` (ignored by Git). In a `.dev.vars` or `.env` file, wrangler expands `$`, so every `$` in the passphrase hash must be written as `\$`. At an authorized deployment they go in with `wrangler secret put`, where no escaping is needed.
