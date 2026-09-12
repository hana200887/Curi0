# Curi0 assessment-platform TDD evidence

## User journeys

1. As a teacher, I publish a timed test with an answer for every question so that scores are reproducible.
2. As a student, I submit only my chosen answers so that the answer key is never delivered to my browser.
3. As a teacher, I see class and individual statistics that distinguish a missing submission from a zero score.
4. As a teacher, I review an AI draft before it can become an approved insight.
5. As a teacher, I review an evidence-based AI assessment of one submitted student attempt.

## RED and GREEN evidence

| Behavior | RED evidence | GREEN command | Guarantee |
| --- | --- | --- | --- |
| Deterministic assessment/domain model | `ERR_MODULE_NOT_FOUND` for `src/assessment.js` | `node --test test/assessment.test.mjs` | Versions, grades, and dashboard rows are computed consistently. |
| AI insight input | `ERR_MODULE_NOT_FOUND` for `src/insight.js` | `node --test test/insight.test.mjs` | Gemini input contains aggregate statistics only and missing configuration is safe. |
| Grading payload | `ERR_MODULE_NOT_FOUND` for `src/grade-request.js` | `node --test test/grade-request.test.mjs` | A request cannot carry answer keys, invalid choices, or over 50 answers. |
| Teacher draft validation | `ERR_MODULE_NOT_FOUND` for `src/assessment-draft.js` | `node --test test/assessment-draft.test.mjs` | Correct choices are split from student-visible questions. |
| Student AI input | `ERR_MODULE_NOT_FOUND` for `src/student-insight.js` | `node --test test/student-insight.test.mjs` | Identity is excluded; only graded evidence enters the individual draft. |

## Latest verification

On 2026-09-08:

- `npm.cmd test`: 17/17 passed.
- `npm.cmd run test:coverage`: 97.99% lines, 85.29% branches, 95.65% functions.
- `npm.cmd run lint`: passed.
- `npm.cmd run build`: passed.
- API JavaScript syntax was checked with `node --check` for the Firebase admin, grade, insight, approval, class, join, and publish functions.

## Known verification boundary

Firebase integration requires a real Firebase project with Authentication, Firestore, Firestore Rules, and a server-only Admin credential. Those credentials are intentionally not created or stored in this repository, so live authorization and Firestore transactions must be exercised after configuration in a Firebase project.
