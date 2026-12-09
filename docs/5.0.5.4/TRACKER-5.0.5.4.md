# NORTHSTAR 5.0.5.4: requirement tracker

Status as of 2026-12-09 (rows 24–25 added for application version 5.0.5.5). Each column needs its own evidence. A column is **Yes** only with that evidence. "Emulated" is not "iPad tested". "Simulated" is not "Real Canvas verified".

| Column | Meaning |
|---|---|
| Implemented | Code committed on the branch |
| Locally tested | Automated tests (Vitest, Worker runtime) pass on the committed code |
| Security qualified | Covered by the threat model with a passing adversarial or security test (SECURITY-TESTING-5.0.5.4.md) |
| Browser tested | Playwright journeys in Chromium pass |
| iPad tested | Checked on a physical iPad by the owner |
| Deployed | Running on `northstar-505` after the owner's approval |
| Real Canvas verified | Confirmed by the owner against the real Canvas account |

| # | Requirement (WP) | Implemented | Locally tested | Security qualified | Browser tested | iPad tested | Deployed | Real Canvas verified |
|---|---|---|---|---|---|---|---|---|
| 1 | Token entry through the NORTHSTAR interface only (WP-10) | Yes | Yes | Yes (T-07) | Yes (J111) | No (emulated J116) | No | No |
| 2 | Validation against Canvas before saving (WP-05) | Yes | Yes | Yes (T-19) | Yes (J111, J112) | No | No | No |
| 3 | AES-256-GCM encryption, random nonces, tag verification, versioned envelope (WP-03) | Yes | Yes | Yes (T-01, T-02) | n/a | n/a | No | n/a |
| 4 | Account and host binding of the ciphertext (WP-03) | Yes | Yes | Yes (T-03, T-06) | n/a | n/a | No | n/a |
| 5 | Key separate from ciphertext; backend-only access; provisioning without display (WP-03) | Yes | Yes | Yes (T-16, T-18) | n/a | n/a | No (key created at Stage D deploy) | n/a |
| 6 | Key rotation and fail-closed key loss (WP-03) | Yes | Yes | Yes (T-16) | n/a | n/a | No | n/a |
| 7 | Worker-only Canvas communication; browser never authenticates to Canvas (WP-06) | Yes | Yes | Yes (T-13) | Yes (J111) | No | No | No |
| 8 | HTTPS-only configured host; SSRF, redirect and pagination-link protection (WP-06) | Yes | Yes | Yes (T-04, T-05) | Yes (J113) | No | No | No |
| 9 | Session security: owner session, CSRF, no CORS, reauthentication within 15 min, rate limits (WP-04) | Yes | Yes | Yes (T-10, T-11, T-12) | Yes: J117 (recent sign-in accepted), J118 (aged sign-in refused; recovery path), J119 (token not visible), J120 (no write path); L-13 closed | No | No | No |
| 10 | No token in logs, audit, errors, URL, AI or GitHub (WP-04, WP-11) | Yes | Yes | Yes (T-08, T-09, T-17, T-18) | Yes (J111 sweep) | No | No | No |
| 11 | Security event monitoring (audit `canvas-credential`) (WP-04) | Yes | Yes | Yes | n/a | n/a | No | No |
| 12 | Courses, enrollments and grades, assignments, submissions, calendar (WP-07) | Yes (5.0.5.3 read path, now token-authenticated) | Yes | Yes (T-20) | Yes (J111 and existing journeys) | No | No | No |
| 13 | Modules, pages, files (WP-08) | Yes (same) | Yes | Yes (T-20) | Yes (existing journeys) | No | No | No |
| 14 | Announcements and discussions (WP-08) | **No: deferred, D-503-01** (link-only) | n/a | n/a | n/a | n/a | n/a | n/a |
| 15 | Synchronization; revocation detection; re-probe after failure (WP-09) | Yes | Yes | Yes (T-15) | Yes (J114) | No | No | No |
| 16 | Replace and disconnect (deletion) (WP-10) | Yes | Yes | Yes | Yes (J115) | No | No | No |
| 17 | Token deletion in Canvas on disconnect | **No** (KNOWN-LIMITATIONS L-3; the owner deletes it in Canvas) | n/a | n/a | n/a | n/a | n/a | n/a |
| 18 | One credential per account across Safari and Home Screen (WP-13) | Yes | Yes (Worker) | Yes | n/a | No | No | No |
| 19 | iPad/PWA usability: 44-point targets, 16 px inputs, no API caching (WP-13) | Yes | n/a | Yes (cache) | Yes (J116, emulated) | **No** | No | n/a |
| 20 | AI under $0: credential unreachable from AI; Canvas context only through user selection (WP-11) | Yes | Yes | Yes (T-17) | n/a | n/a | No | No (AI off until zero-spend verification) |
| 21 | Deployment: Stage D token mode guard; key provisioning; owner-approved additive migration (WP-14) | Yes | Yes (deployment tests) | Yes (T-21) | n/a | n/a | No | n/a |
| 22 | Bundle within OD-501-06 without raising budgets | Yes (terser) | Yes (`check:bundle`) | n/a | Yes | n/a | No | n/a |
| 24 | Encryption preflight before any token is created (5.0.5.5, Stage D directive Part II.B) | Yes | Yes (10 unit, 4 Worker tests) | Yes (negative control) | Yes (J117, J121) | No | No | No (owner step 6 is the production check) |
| 25 | 44 px touch area for "Open in Canvas" links (5.0.5.5) | Yes | n/a | n/a | Yes (J117, emulated) | No | No | n/a |
| 26 | Token validation without the profile: 401 rejected, 403 = resource not permitted, confirmed on courses/enrollments; honest connection states (5.0.5.6, DEFECT-5.0.5.6-PROFILE-403.md) | Yes | Yes (12 + 8 unit tests; negative control) | Yes (allowlisted GETs only, no token exposure) | Yes (J122) | No | No | No (owner retries on 5.0.5.6) |
| 23 | Documentation: 15 deliverables (WP-14) | Yes (README.md index) | n/a | n/a | n/a | n/a | n/a | n/a |
