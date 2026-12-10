# NORTHSTAR 5.0.5.7 — Preview and owner testing

Owner decision D-5057-02. Production (`northstar-505`, 5.0.5.6) is not changed by anything in this document.

## 1. What the preview is

| | Production | Preview |
|---|---|---|
| Worker | `northstar-505` | `northstar-preview` |
| Address | https://northstar-505.s0ndvyr.workers.dev | https://northstar-preview.s0ndvyr.workers.dev |
| Database | D1 `northstar-505` | D1 `northstar-preview` (created on the first preview deployment, empty) |
| Token encryption key, server secret | production's own | the preview's own, generated on its first deployment, never displayed |
| Workflow | `.github/workflows/northstar-505-deploy.yml` (branch `claude/northstar-5-0-1-impl-re525z`) | `.github/workflows/northstar-preview-deploy.yml` (branches `development/*`) |
| GitHub environment (approval) | `northstar-505` | `northstar-preview` |

The preview runs the same qualified code and the same Canvas settings as a production 5.0.5.7 would (personal token,
`nnps.instructure.com`, the 12 read-only resources, NSX-027 record). `scripts/preview-config.mjs` writes its configuration
from the committed one and refuses the production Worker name, database (name or id) and address. Every run compares
the account's Workers before and after and fails if any Worker other than `northstar-preview` changed.

## 2. One-time set-up in GitHub (owner)

1. GitHub › the repository › **Settings › Environments › New environment**, name it exactly `northstar-preview`.
2. Tick **Required reviewers**, add yourself, **Save protection rules**. (Without this rule the workflow deploys nothing.)
3. In the same environment, **Add environment secret**:
   - `CLOUDFLARE_API_TOKEN`: a Cloudflare API token with *Workers Scripts: Edit* and *D1: Edit* on your account. The
     production token works if it has both permissions.
   - `NORTHSTAR_OWNER_PASSPHRASE`: the passphrase you will sign in to the preview with (it may differ from production).
   - Optional `CLOUDFLARE_ACCOUNT_ID`, only if the token reaches more than one account.
4. Do **not** add `NORTHSTAR_D1_MIGRATION_APPROVAL` here: the preview database is new and holds no production data, so
   its migrations are applied by the approved preview job itself. Production's migration rule is unchanged.

## 3. Deploying the preview

1. GitHub › **Actions › "NORTHSTAR preview — Qualify and deploy (northstar-preview only)"**, open the run for the latest
   commit on `development/5.0.5.7-developer-console`.
2. If the environment did not exist when the run started, its *approval check* job failed with "OWNER ACTION REQUIRED":
   after step 2, use **Re-run jobs › Re-run failed jobs**.
3. When **Deploy to northstar-preview** shows *Waiting for review*: **Review deployments › northstar-preview › Approve and deploy**.
4. The run's summary lists the live checks and the Worker comparison ("unchanged northstar-505").

## 4. Testing on the iPad

1. Safari › https://northstar-preview.s0ndvyr.workers.dev. The top bar shows `5.0.5.7`.
2. **Developer Console**: the *Diagnostics* chip on the dashboard, or **Settings › Advanced › Open Developer Console**.
   - *System Monitor*: every row says where it came from. Signed out, server rows say *Not verified*; that is expected.
   - Sign in (Settings › Canvas) and press **Refresh**: Worker, deployment, database (migrations 0001–0003) and
     encryption should then come from the server snapshot.
3. **Canvas connection test** (only you, only in NORTHSTAR's page):
   1. In Canvas, create a token (Account › Settings › Approved Integrations › New Access Token, with an expiry date).
   2. Preview › Settings › Canvas: sign in, type `nnps.instructure.com`, paste the token **only into the token field**,
      press **Check and save token**.
   3. Whatever happens, open **Developer Console › Connection Inspector**. The *Canvas request timeline* lists each check
      (profile, courses, enrollments) with its status, content type, classification, edge (e.g. Cloudflare), ray id,
      which User-Agent was sent (*browser* or *fallback*), and the timing.
4. **Send back**: Developer Console › **Copy full diagnostic report** (or *Diagnostic Export › Canvas report*), and paste
   it to me. It is sanitized before it leaves the page: no token, keys, cookies, passphrase or course content.
   If the clipboard is refused, the report is shown selected: use Copy from the menu, or Download.
5. Never paste the token itself into a chat, GitHub, a report or a file.

## 5. Afterwards

- The preview keeps its own encrypted copy of the token in its own database. To remove it: preview › Settings › Canvas ›
  **Disconnect**; to revoke it everywhere, delete the token in Canvas (Approved Integrations).
- Production stays on 5.0.5.6 until you separately authorize a 5.0.5.7 production deployment.
