# NORTHSTAR 5.0.0 — Live Development Preview and Review Guide

**Date:** 2026-11-28 · **For:** reviewing the real NORTHSTAR 5.0 application on your iPad

## 1. Two ways to see the live app

| | Codespace dev server | Isolated Cloudflare Pages preview |
|---|---|---|
| **What runs** | The source in your codespace, served live by Vite (`npm run dev`) | A production build (`npm run build`) of a pushed commit |
| **Address** | `https://<codespace>-5173.app.github.dev/` (Private: your GitHub account only) | `https://<branch-alias>.<project>.pages.dev/` |
| **Needs a push?** | No | Yes, and a one-time project setup by you |
| **Offline / service worker** | No (dev mode) | Yes |
| **Setup** | `CODESPACES-IPAD-SETUP-GUIDE.md` §5 | `CLOUDFLARE-PAGES-ISOLATED-PREVIEW-GUIDE.md` |

Both serve the real React/Vite app from `apps/web/`. Neither is the 4.4 site, and neither is production.

## 2. Confirm which build you are looking at

Check three things:
1. **Every screen:** the top bar shows `PREVIEW · 5.0.0 · <sha7>`. If it also shows `+ LOCAL CHANGES`, files were edited in the codespace but not committed.
2. **Safari tab title:** `NORTHSTAR 5.0.0 · Preview <sha7>`.
3. **Settings → About this build**:
   - **Version:** `5.0.0`
   - **Channel:** Development preview — not production
   - **Commit:** the full 40-character SHA
   - **Branch**
   - **Working tree:** clean, or uncommitted changes
   - **Built by:** GitHub Codespace, Cloudflare Pages, GitHub Actions or Git checkout
   - **Built at**

Compare the commit with `COMMIT-AND-TREE.txt` in the handoff.

## 3. What to review: the changes in this handoff

### WC-03: course progress is always derived (owner decision 2026-11-28)

1. Go to **Courses → Add course**.
   - **Expect:** fields for Course code, Course name, Instructor and Course accent only, with **no progress field**. The hint says progress is calculated from the course's assignments (0% until assignments exist).
2. Add a course, for example `QA 101`.
   - **Expect:** its card shows **`0% course progress · 0 assignments`**.
3. Go to **Assignments**, add an assignment for that course, then return to **Courses**.
   - **Expect:** still **0%**, because a new assignment is open. Progress counts only closed assignments (Submitted or Graded), and those are provider-owned states.
4. Look at a demo course with demo assignments, for example ENG 204.
   - **Expect:** its percentage equals closed assignments divided by all its assignments. The same number appears on the Dashboard "Course pulse" and on the course hub (**Open course hub**).
5. Edit the course (the pencil icon) and save.
   - **Expect:** still no progress field, and the percentage does not change.

### WC-05: "Scored" in the Gradebook (owner decision 2026-11-28)

1. Go to **Gradebook → Add grade record**.
   - **Expect:** the **Status** options are **Scored, Pending, Missing, Excused**. "Graded" is not listed.
2. Save a record with status **Scored**, for example 9 of 10.
   - **Expect:** its row shows **`SCORED · PERSONAL`** and **`9 / 10`**.
3. Look at the demo grade records.
   - **Expect:** they also show **SCORED** (with a DEMO label).
4. Go to **Assignments**.
   - **Expect:** provider-owned assignment states still read **Graded**. That is the provider's assignment state, which deliberately keeps its label.

Your stored data does not change: a saved record keeps the stored value `graded`, as before. Existing backups and saved workspaces load exactly as they did.

### Preview identity

- **Expect:** the badge is on every screen; Settings shows the build details (§2).

## 4. Everything else worth a look (unchanged foundation behaviour)

| Area | Try | Expect |
|---|---|---|
| Navigation | The sidebar (a horizontal strip on narrow screens), the **Search / Go** command palette, the skip link | Every workspace opens; the palette closes with Escape and focus returns |
| Assignments | Create an assignment, change its personal status, open its detail page, attach a small file | Survives a reload; DEMO and PERSONAL labels are shown; Submitted/Graded cannot be set locally |
| Calendar, Resources, Study Lab, Review Center | Create one item in each | Saved locally; Study Lab is self-guided flashcards with no timers or graded attempts |
| AI Workspace, Canvas page | Open them | Clearly labelled **simulation / not connected**. No provider or Canvas account is connected |
| Settings | Switch Midnight/Light; export a backup | The theme persists; the backup downloads as JSON (attachments are excluded, as stated) |
| Two tabs | Open the app in two Safari tabs and edit in one | The other tab updates without a reload |
| Offline (Pages preview or `npm run preview` only) | Load once, turn on Airplane Mode, reload | The app still opens, and edits are saved locally |

All data stays in this browser on this iPad. A codespace preview and a Pages preview are different origins, so each has its own separate local workspace, starting from the labelled demo data.

## 5. What this review is not

- **Not production.** The 4.4 site at `s0ndvyr.github.io/NORTHSTAR-2.0` is unchanged and still the production site. Hosting for 5.0 is decided in 5.0.6 (D-4).
- **Not the D-6 qualification.** The physical iPad and manual accessibility checklists are deferred to 5.0.6 by your decision. Impressions from this review are welcome, but they are not recorded as device evidence.
- **Not A-1.** Phase 5.0.0 closes only when `qualify.sh` (or the CI workflow) passes on the final commit.

## 6. Reporting what you see

For each issue, note:
- the commit from the badge;
- the screen (route);
- what you did, what you expected and what happened;
- the orientation (portrait or landscape);
- the theme (Midnight or Light).

A screenshot is enough. Anything within Phase 5.0.0 scope is fixed with a regression test, followed by a new A-1 on the fixing commit.
