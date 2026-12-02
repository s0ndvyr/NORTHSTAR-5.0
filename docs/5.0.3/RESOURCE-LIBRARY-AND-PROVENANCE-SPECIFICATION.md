# Phase 5.0.3 — Resource Library and Provenance Specification

Implements §6 of the 5.0.3 assignment (the owner's restatement of the Courses/Resources decisions recorded as "A/A/A/A/A"; see PHASE-5.0.3-SCOPE-AND-BASELINE.md §3 for the source). Code: `src/domain/resource-library.ts`, `src/domain/provider-store.ts` (resource overlays, version history), `src/domain/academic-repository.ts` (personal resource fields), `src/workspaces/ResourceLibraryWorkspace.tsx`, Study Lab in `src/App.tsx`. Tests: `resource-library.test.ts` (11), `cross-workspace.test.ts`, journeys J75, J76.

## 1. Decisions implemented

| # | Requirement | Implementation |
|---|---|---|
| 1 | Preserve the Canvas module/folder hierarchy | Modules in Canvas `position` order, items in their order with their indent; sub-headers, assignments, quizzes, discussions and external tools stay listed (link-only where NORTHSTAR does not show them). Pages and files that no module lists are kept in **Not in a module**. Not flattened |
| 2 | Lectures, readings, slides, documents, videos, links, datasets, references | `ResourceType` with a certainty: **from the file type** (source), **inferred**, or **set by you** |
| 3 | Automatic connections to modules, assignments, topics and study activities, with manual correction | Relationships with a basis; confirm, reject or add as personal overlays (Canvas items) or personal fields (your resources) |
| 4 | Study guides, summaries, flashcards and practice questions with source references | `StudyCard.kind` and `sourceRefs`; the study guide lists them and their sources |
| 5 | Preserve versions; identify updates and removals | Canvas-reported changes from the sync history, with previous identity values; "updated recently"; removed and unavailable states; removed items with your data are kept |

## 2. Identity and deduplication

Each canonical record (page, file, module link, or personal resource) is **one** library entry, keyed by its canonical id. A module item that points at a page or file references that entry (`entryId`); a file listed in three modules is one entry shown under each module with the same personal data, and the entry lists all its module names. Test: "lists modules and items in Canvas order with every item type kept, and resources once each".

## 3. Types

| Source | Rule | Certainty |
|---|---|---|
| File | extension / content type: ppt, pptx, key, odp → slides; mp4, mov, m4v, webm, avi, mkv, video/* → video; csv, tsv, xls(x), ods, json, sav, dta, parquet, spreadsheets → dataset; pdf, doc… → document | source |
| File | audio → lecture; images → reference; "lecture"/"reading" in an untyped name | inferred |
| Canvas page | reading | inferred |
| Link | known video hosts (YouTube, Vimeo, Panopto, Kaltura, Loom; exact host match, so `youtube.com.evil.example` is not one) → video | inferred |
| Link | otherwise link | source |
| Your resource | the type you chose, else inferred from the link | yours / inferred |
| Any Canvas item | your type overrides (overlay `resourceType`) | yours |

Unsafe URLs (`javascript:`, non-https) are never opened or treated as video (`safeExternalUrl`).

## 4. Relationships

| Basis | Definite? | Source |
|---|---|---|
| **Linked from the assignment instructions** | yes | an assignment's sanitized `descriptionLinks` URL equals the resource's Canvas URL (or a link's URL) |
| **Listed in the module** | yes | the module lists the assignment itself; it is shown in place in the module and links to the assignment (a module relationship, kept in order) |
| **Suggested: same module** | no | the resource and an assignment are in the same module |
| **Linked by you** | yes | overlay `confirmedAssignmentIds` (Canvas items) or `assignmentIds` (your resources) |

Corrections: **Confirm** turns a suggestion into "Linked by you"; **Not related** records the assignment in `rejectedAssignmentIds` and the suggestion disappears; **Remove** deletes your own link; **Link to an assignment…** adds one. Only suggestions can be rejected (definite links come from Canvas). Linking an assignment you had rejected clears that rejection. Every correction is a NORTHSTAR overlay; the Canvas record is compared before and after in J75 and is unchanged. Topics: your resources carry a `topic`; Canvas items carry module names and your tags. Study activities: study items whose `sourceRefs` include the resource are listed with it ("Study items from this source") with a link to create one.

Tests: "suggests same-module assignments, records instruction links as definite, and applies your confirm/reject", "an assignment whose official instructions link to a resource URL is a definite relationship"; J75. Negative control NC-8 (rejected suggestions return) is caught.

## 5. States

| State | Rule | Shown as |
|---|---|---|
| available | — | — |
| locked | Canvas `locked`/`locked_for_user` | "Locked in Canvas"; locked modules are marked |
| hidden | Canvas `hidden` | "Hidden in Canvas" |
| unavailable | not returned on the last complete read | "Not returned by Canvas on the last read (not treated as deleted)" |
| removed | tombstoned by a complete read | Listed under **Removed from Canvas · kept because you added notes or links** only when you had personal data on it; otherwise not shown (negative-control test) |
| permission denied | the course's files (or pages/modules) scope returned 403 | course note: "Canvas does not allow this account to list files for this course; nothing is shown or assumed for them" |
| partial read | an incomplete scope read | "The last read of … was incomplete; nothing missing from it is treated as removed" |

## 6. Versions

NORTHSTAR does **not** download or keep earlier file contents. It keeps a durable **version reference**: Canvas's own `updated_at` for the resource ("Canvas version: Updated …"), plus every change Canvas reported in the sync history. Since 5.0.3 the history records the previous value of file and page identity fields (`displayName`, `providerUpdatedAt`, `sizeBytes`, `contentType`, `locked`, `hidden`, `lockedForUser`, `published`), so the library can say "Changed: displayName · displayName was “Lab3-Handout.pdf”". Page bodies and grades are never written into history (unchanged `VALUE_FREE_HISTORY` rule). A change in the last 14 days marks the entry "updated recently" and matches the "Updated recently" filter.

## 7. Study materials with sources

Study Lab items have a kind — **flashcard**, **practice question** or **summary** — and optional `sourceRefs` (resource, assignment, module or course; id and title). "Create a study item from this" in the library opens the Study Lab editor with that resource selected. The item shows "From: <title>" (or "(no longer available)" when the source was removed). The course study guide groups items by kind, adds "(source: …)" to each and lists "Sources referenced" once each.

Scope limits kept (NS-SCOPE-001): study items are self-written and self-rated; **no quiz or test engine, no question bank, no graded attempts, no timers** — a study item can never store a score or attempts (validator; negative control NC-10). **No AI generation** of guides, summaries or questions (that is 5.0.5); the guide is a deterministic compilation of the student's own items.

## 8. Library interface

Per course (active courses by default; "Include archived and concluded courses" adds the rest): header with a link to the course hub, access notes, modules with their items in order, **Not in a module**, **Removed from Canvas**, **Your library**. Filters: search (titles, notes, tags, module names), course, type, status (updated recently; locked, hidden or removed), used in study. Filters narrow the modules shown but never reorder or flatten them. Entries expand to show type and certainty (changeable), modules, topic, tags, Canvas version, changes, relationships with their basis and correction buttons, study items, and (Canvas items) your notes, tags and bookmark.
