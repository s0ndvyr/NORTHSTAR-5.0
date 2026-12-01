# Phase 5.0.2 — Cross-Workspace Integration Record

Every workspace reads assignments through the 5.0.1 unified projection (`projectWorkspace`). It reads their state only through `selectAssignmentLifecycle` and the helpers built on it: `isFinishedForPlanning`, `needsAttention` and `assignmentStateText`. The architecture guard enforces this. The table follows PERSONAL-COMPLETED-STATE-SPECIFICATION.md §5 and WORKSPACE-INTEGRATION-CONTRACTS.md.

| Consumer | 5.0.2 behaviour | Evidence |
|---|---|---|
| **Assignments workspace** | Two badges with provenance. Personal status control: Completed shown but unavailable, with the reason, while a local item cannot be stored as v2.<br>Summary counts: Open, Needs attention, **Completed by you**, **Submitted / graded**.<br>Separate **Personal** and **Official** filters. Planning groups: Needs attention, Due today, Next 7 days, Later, No due date, Finished for planning. Grouped/list toggle.<br>Personal target date (v2) with sort "your target date". | J59, J60, J65; `workspace-intelligence` tests |
| **Assignment detail** | Badges; personal status control; official Canvas panel unchanged, plus **Where to do this work** (the destination, with the Canvas link beside it) | J60, J68 |
| **Dashboard** | "SUBMITTED / GRADED" stat with "N more completed by you · not confirmed as submitted"; never one merged "done" figure. Open, overdue and upcoming counts exclude finished-for-planning work. The priority queue uses the same rules | J60; `academic-repository.test` notifications |
| **Notifications** | No due or overdue alert for finished-for-planning work. Past due and completed by you without provider confirmation gives a low-key info line: "You marked this complete; it is not confirmed as submitted" | `academic-repository.test` (notifications) |
| **Courses / course hub** | Progress = finished-for-planning ÷ assignments. The course hub lists coursework with its state text and links to the assignment | `course-progress-and-grade-labels.test`, J65 |
| **Calendar** | Deadlines stay visible. Finished ones are muted with ✓. Personal targets appear as separate "YOUR TARGET" entries for unfinished work, never replacing the official deadline | J65 |
| **Study guide (course)** | "Open coursework" excludes finished-for-planning work. State text never says "submitted" for a personal completion | `workspace-intelligence` |
| **Search / command palette** | Assignment results show the state text (for example "Graded (demo data)", "Completed by you") | `workspace-intelligence` |
| **Gradebook** | **No effect** (spec §5): Completed creates no grade and changes no grade item. Official Canvas grades and personal "Scored" records are unchanged | `academic-repository.test` (grade records) |
| **Resources / attachments** | Attachments stay assignment-owned. The workspace archive carries their bytes. Canvas files and pages are unchanged | J61–J63 |
| **AI context contract** | Assignment facts are now `personalStatus`, `officialStatus` (with "(demo data)") and a note when completed by the student without confirmation. The simulation summary reports `completedByStudent` and `submittedOrGraded` separately. No model is called | `ai-assistance.test` |
| **Provider overlay (Canvas)** | Planning status gains "Completed (marked by you)". A refresh never changes it. The official record still shows Canvas's state | J60 |

**Not built (later phases, unchanged scope):**
- full Dashboard Studio (5.0.4);
- full Calendar and Resources (5.0.3);
- AI provider (5.0.5);
- course archive/hide (WC-04, 5.0.3).
