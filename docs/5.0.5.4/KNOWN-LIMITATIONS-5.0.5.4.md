# NORTHSTAR 5.0.5.4: known limitations

**Deliverable 12 of 15.**

| # | Limitation | Consequence | What would remove it |
|---|---|---|---|
| L-1 | **No real Canvas verification.** Every test uses the simulated tenant and synthetic tokens | Real Canvas behaviour is unproven: profile shape, 401 on revocation, pagination headers, rate-limit responses, the scopes a real token actually grants | The owner's connection approval, then the checks in OWNER-CONNECTION-GUIDE-5.0.5.4.md Part D |
| L-2 | **Canvas documentation not re-checked.** The documentation hosts are unreachable from Claude's build environment | No endpoint, parameter or schema was added. The allowlist from earlier phases (which cites the documentation) is reused as is | Not needed unless endpoints are added |
| L-3 | **No automatic token deletion in Canvas.** Disconnect deletes NORTHSTAR's copy only. The token keeps working in Canvas until the owner deletes it there (Account › Settings › Approved Integrations) | A copy obtained before disconnect, for example through a Worker compromise, would remain usable | A verified Canvas token-deletion call, after the endpoint is checked against the Canvas documentation and the owner approves adding it (it would be the first non-GET call) |
| L-4 | **Broad token authority.** A personal token is not scoped; NORTHSTAR treats it as able to do anything the owner can | NORTHSTAR only makes allowlisted GETs, but the decrypted token is as powerful as the owner | Give the token an expiry date in Canvas; delete it when no longer needed |
| L-5 | **Announcements and discussions deferred** (D-503-01) | Link-only in NORTHSTAR | A new owner decision (closure report, owner action M-6) |
| L-6 | **Token expiry is not read.** Canvas shows the expiry date in its own settings; NORTHSTAR only learns of expiry when Canvas answers 401 | The page then says "Your token stopped working" | Accepted |
| L-7 | **One account, one token.** The Worker is single-owner (`accountId` "owner") | As designed for a single-owner deployment | Multi-user would need per-user identities, out of scope |
| L-8 | **Physical iPad not tested** | Only emulated (IPAD-PWA-TESTING-5.0.5.4.md) | The owner's checklist P-1…P-8 |
| L-9 | **Key step order.** The token key is created before the Worker upload, following the 5.0.5.3 developer-key pattern | If the Worker never existed, `wrangler secret put` may create it first | Stage D is expected after a Stage A deployment exists |
| L-10 | **Development and preview servers** keep the credential in memory with a random key | It is lost on restart. Intended: no persistent token outside the production Worker | Accepted |
| L-11 | **Password managers** may offer to save the field despite `autocomplete="off"` | The token could end up in a password manager | The owner declines the prompt (P-4) |
| L-12 | **AI stays disabled** until the zero-spend verification is recorded ($0 policy) | Canvas data reaches AI features only once AI is enabled, and only through the user-selected context | The existing zero-spend gate (ZERO-SPEND-VERIFICATION-5.0.5.md) |
| L-13 | **Reauthentication screen path not browser-tested.** The 15-minute rule is enforced and tested in the Worker; the token journeys run against the development BFF, which has no owner sessions | The panel's behaviour on `reauthentication-required` (sign out, show the sign-in form) is checked only by code review | A Worker-served journey with an aged owner session |
