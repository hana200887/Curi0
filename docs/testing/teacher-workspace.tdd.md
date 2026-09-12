# Teacher workspace TDD evidence

Journeys derived from the teacher assessment request:

1. A teacher creates a class and reaches working pages for assessments, students, and settings.
2. A teacher imports or edits 1–50 questions, confirms answer keys, saves a draft, and reloads it without invented class results.
3. A signed-in teacher saves and publishes a server-side draft; student questions never contain keys.
4. A student creates an authenticated account, joins with a class code, and can retrieve only published questions and their own scored result.

| Guarantee | Evidence | Result |
| --- | --- | --- |
| Local data corruptions and stale browser tabs cannot overwrite saved work | `test/local-workspace.test.mjs` | PASS |
| Import validates question blocks, CSV quoting, answer keys, and spreadsheet-formula safety | `test/assessment-import.test.mjs` | PASS |
| A teacher workspace authorizes before reads, locks published drafts, and returns real attempts only | `test/teacher-workspace.test.mjs` | PASS |
| Public APIs reject malformed input and unauthenticated requests | `test/api-boundaries.test.mjs` | PASS |
| Browser authoring creates a class, imports a question, saves, and reloads it | `e2e/teacher-authoring.spec.ts` via `npm.cmd run test:e2e` | PASS |
| Student workspace checks membership before class data and exposes no answer key | `test/student-workspace.test.mjs` | PASS |
| Registration validates display name, email, password length and confirmation | `test/auth-form.test.mjs` | PASS |

Commands run 2026-09-08:

```text
npm.cmd test                 # 57 passed
npm.cmd run test:coverage    # 85.39% lines, 85.45% branches
npm.cmd run test:e2e         # 1 passed
npm.cmd run build            # passed
npm.cmd run lint             # passed with React advisory warnings
```

Known boundary: Firebase credentials were not present in the local environment, so no live Firestore user or production deployment was exercised. The offline mode intentionally cannot publish or show student results.
