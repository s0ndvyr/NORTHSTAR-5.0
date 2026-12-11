# NORTHSTAR 5.0.6.1 — Appearance store: schema, validation and migration

**Owner and authority.**
- Module: `src/domain/appearance-store.ts`, a pure domain module and the only one that touches these keys.
- UI: `features/appearance/AppearanceProvider.tsx`.
- Authority: owner decision D-6.
- Persistence inventory: docs/5.0.0/SOURCE-TREE-AND-PERSISTENCE-INVENTORY.md §17.

## Keys

| Key | Contents |
|---|---|
| `northstar-5-appearance-v1` | The store (below) |
| `northstar-5-appearance-unreadable-v1` | The original text, kept once before a write would replace unreadable or partly invalid text; never deleted automatically |
| `northstar-theme` | The 5.0.0–5.0.5.7 theme key: read when no store exists; written in step on every save; never removed |

## Schema (v1)

```json
{
  "format": "northstar-appearance", "schemaVersion": 1, "revision": 4, "updatedAt": "2026-12-11T…Z",
  "theme": "midnight" | "light",
  "courses": { "<course id>": { "color": "blue|violet|teal|amber|rose|slate", "icon": "cap|book|library|target|calendar|clipboard|document|spark", "pinned": true } },
  "courseOrder": ["<course id>", "…"]
}
```

- Course ids match `^[A-Za-z0-9:._~-]{1,200}$`. They are the canonical course id: the local id, or the Canvas course's provider record id.
- Limits: 1,000 course entries and 1,000 ids in the order. An unknown field may be at most 4,000 characters.
- A course entry with no remaining fields is removed. A `pinned: false` is not stored.

## Validation (`parseAppearanceStore`)

| Input | Result |
|---|---|
| Not an object, a wrong `format`, or a missing or invalid `schemaVersion` | Not a store (null): the text is kept aside and defaults are used |
| Unknown theme | Midnight; reported |
| An invalid colour, icon, pin value or course id, or a non-object entry | That field or entry is dropped; reported; the original text is kept aside before the next write |
| A repeated or invalid id in the order | Dropped; reported |
| Unknown fields (top-level or per course) | Kept and written back unchanged (forward compatibility) |
| `schemaVersion` > 1 | Read and shown, **never overwritten**; changes last for the visit only |

## Writes (`saveAppearance`)

- **Revision.** The save becomes revision base + 1.
- **Another tab.** If another tab saved a newer revision, nothing is written: the provider adopts that store and applies the change on top.
- **Read-back.** The written text is read back and compared. On a mismatch or failure, the previous text is put back and the failure is reported in Settings › Appearance and Worlds.
- **Theme.** Every successful save also writes `northstar-theme`.

## Migration

- **First load with no store.** The theme comes from `northstar-theme` (`light` → Light, anything else → Midnight). Nothing is written until the first change.
- **Older builds.** 5.0.5.7 ignores the appearance key, and reads and writes `northstar-theme`, which stays in step. The 5.0.5.7 build was run on data written by 5.0.6 (evidence/compat-5.0.5.7-result.json):
  - its theme was applied;
  - its dashboard, courses and course hub loaded;
  - its academic workspace, dashboard store and appearance store were left byte-identical;
  - back on 5.0.6, the pins and theme were intact.
- **Overlap with older colour fields.** `AcademicCourse.color` (local courses) and the Canvas course overlay colour are unchanged and still editable. The appearance colour is the one NORTHSTAR displays. Unifying the three belongs to 5.0.6.6 (known limitation).

## Lifecycle

- Entries are keyed by course id and are independent of archive, hide, conclusion or lost Canvas access.
- A course that leaves the view keeps its entry, and the preference returns with it (unit test; J144).
- Nothing is pruned automatically.
