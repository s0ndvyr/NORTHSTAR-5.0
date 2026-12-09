# Phase 5.0.5 — Canvas Authorization Request (SEEK, owner decision Addendum §2)

**Status: prepared for the owner to send. NOT obtained.** NSX-027 stays closed until a written authorization is received and its reference is recorded (§5). Nothing in this document authorizes, or was used for, any live Canvas access.

## 1. Who to ask

| Role | Why | How to find them |
|---|---|---|
| **The district's Canvas administrator** (usually in instructional technology or the LMS team) | Issues Canvas developer keys with enforced scopes, and can say whether this use is permitted on the district's Canvas | Ask a teacher, the school's technology contact, or the district help desk who administers Canvas. The tenant NORTHSTAR 4.4 used is `nnps.instructure.com`. **The owner should confirm this is still their school's Canvas address** |
| **The district's student-data-privacy or policy contact** | Approves third-party tools that process student data | Usually named in the district's technology or data-privacy policy |
| **A parent or guardian** (if the student is under 18) | The district may require their signature for a student-built tool | — |
| **Instructure** (only if the district says it is required) | Instructure's API Policy can require Instructure's own permission for some uses (NS-CAN-011) | The district administrator knows whether this applies |

Claude cannot identify the named people and has not contacted anyone. The owner sends the request.

## 2. What is requested

1. **Written confirmation** that this single-student, read-only use of the Canvas API is permitted. It should name:
   - the Canvas address;
   - the account role (student, the owner's own account only);
   - the read-only scopes in §3;
   - any conditions the district attaches.
2. **A Canvas developer key (API key)** with **enforced scopes** limited to §3, for the OAuth 2.0 authorization-code flow. Redirect URI: `https://<NORTHSTAR 5.0.5 Worker address>/api/northstar/v1/oauth/callback`. The address is known only after the owner authorizes deployment of the Worker; it will be sent to the administrator then.

## 3. The read-only access requested (exact list; all GET)

```
url:GET|/api/v1/users/:user_id/profile
url:GET|/api/v1/courses
url:GET|/api/v1/users/:user_id/enrollments
url:GET|/api/v1/courses/:course_id/assignment_groups
url:GET|/api/v1/courses/:course_id/assignments
url:GET|/api/v1/courses/:course_id/students/submissions
url:GET|/api/v1/courses/:course_id/modules
url:GET|/api/v1/courses/:course_id/modules/:module_id/items
url:GET|/api/v1/courses/:course_id/pages
url:GET|/api/v1/courses/:course_id/pages/:url_or_id
url:GET|/api/v1/courses/:course_id/files
url:GET|/api/v1/calendar_events
```

These are the 12 entries of NORTHSTAR's server allowlist (`apps/web/src/domain/canvas-resources.ts`, enforced by `apps/web/server/bff/canvas-allowlist.ts`). Announcements and discussions are **not** requested (deferred, D-503-01).

## 4. Request text (for the owner to send; edit the bracketed parts)

> **Subject:** Request for read-only Canvas API access for a personal study organizer
>
> Hello [name],
>
> I am a student at [school] and I have built a personal academic organizer called NORTHSTAR. It helps me plan my coursework, see my deadlines and calendar in one place, and study. I would like permission to connect it to my own Canvas account, read-only, and I am asking for a Canvas developer key with enforced read-only scopes.
>
> **What it would read (only my own data, only these read-only API calls):** my profile, my courses and enrollments, assignment groups, assignments and due dates, my own submission status, grades and instructor feedback, course modules, pages and files lists, and calendar events. The exact list of 12 scopes is attached; every one is a GET request.
>
> **What it will never do:** it will not create, change or delete anything in Canvas. It cannot submit work, take quizzes, post to discussions, send messages, or change grades, submissions or calendar events. With enforced scopes, Canvas itself refuses anything outside the list.
>
> **How credentials are protected:** sign-in uses Canvas's standard OAuth 2.0 authorization. I approve access on Canvas's own screen, and NORTHSTAR never sees my password.
> - The access and refresh tokens are kept only on NORTHSTAR's server (a Cloudflare Worker I control), encrypted.
> - They are never stored in the browser or written to logs.
> - Access tokens expire after about an hour.
> - Disconnecting revokes the authorization, and I can also revoke it in Canvas at any time.
> - The server only allows the read-only calls listed, and is protected by my own login.
>
> **How the data is used:** only for my personal organization (deadlines, calendar, progress) and, when I explicitly ask for it, AI study help. AI help uses Cloudflare Workers AI. Cloudflare states that it does not retain inputs or outputs of standard requests and does not use them for training. Grades and my personal notes are never sent to the AI unless I turn that on for a specific request. Nothing is shared with anyone else, and no other student's data is involved.
>
> **What I am asking for:**
> 1. Written confirmation that this read-only use is permitted (and any conditions).
> 2. A developer key with the enforced scopes attached. I will send the exact redirect address before you create it.
>
> I am happy to answer questions or show how it works. Thank you,
> [name, student ID if appropriate, parent/guardian contact if required]

Attachment: the 12 scopes in §3.

## 5. When a reply arrives

1. Keep the written reply outside the repository if it contains personal data.
2. Tell Claude its reference (for example a date and the sender's role). It is recorded in the NSX-027 row (docs/5.0.1/DECISIONS-AND-RETIREMENT-REGISTER-5.0.1.md) and in this phase's decision register.
3. The developer key's client ID and secret go **only** into the Worker's secret store (`wrangler secret put …`) when deployment is authorized. Never put them in chat, files or Git.
4. Live verification then follows docs/5.0.5/LIVE-VERIFICATION-AND-DEPLOYMENT-GUIDE-5.0.5.md, with separate owner authorization for deployment.

If the district refuses, or cannot issue a developer key, record that answer. Live Canvas stays closed. Personal-access-token mode is **not** a fallback (Addendum §3).
