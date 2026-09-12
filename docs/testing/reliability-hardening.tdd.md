# Reliability hardening validation

## Scope

- Server-owned assessment start time, deadline and submitted duration.
- Per-user grading limits instead of a shared-network limit.
- Student answer recovery after reload and a visible countdown.
- Persisted AI drafts and approved feedback without exposing answer keys.
- Retired legacy endpoints that bypassed the active workspace APIs.

## Tests added or extended

- `test/grade-attempt.test.mjs`: server derives duration from the started session; missing or expired sessions are rejected.
- `test/student-workspace.test.mjs`: opening an unsubmitted assessment creates one server-timed session.
- `test/assessment.test.mjs`: no misleading difficult-question list before submissions; no revision focus after full mastery.
- `test/api-boundaries.test.mjs`: retired endpoints return `410` and cannot bypass current authorization.

## Validation run

2026-09-09: `npm.cmd test` passed 65/65. `npm.cmd run test:coverage` reported 90.02% line coverage, 84.53% branch coverage and 91.67% function coverage. `npm.cmd run test:e2e` passed the local teacher authoring flow. `npm.cmd run build` passed.

## Boundaries

The countdown is a usability signal. The grading endpoint remains the authority: it uses the server-created start session, checks the deadline, and ignores the client-provided duration.
