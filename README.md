# Curi0

Curi0 is an assessment workspace for schools. A teacher creates a class, publishes a multiple-choice assessment of up to 50 questions, and supplies the answer key. Students complete the test. The server grades every attempt deterministically, then builds individual and class dashboards. Gemini drafts an evidence-based teaching note from the computed dashboard; the teacher must review and approve it.

## Product flow

1. A teacher signs in and creates one or more classes.
2. A teacher or student registers with an email and password in Firebase Authentication. Classroom roles are scoped per class: an account becomes a teacher by creating a class, or a student by joining with that class's code.
3. Students join with a class code; this creates the student membership server-side.
4. The teacher creates and publishes a timed assessment with 1–50 questions and an answer for each.
5. Students receive only questions and choices. The answer key is stored in a separate server-only Firestore document.
6. The `grade-attempt` API verifies membership, grades once, and returns only the score and topic breakdown.
7. The teacher dashboard shows submission status, score distribution, topic accuracy, and difficult questions.
8. Gemini drafts a class note from computed statistics. The teacher edits and approves it before it becomes an approved insight.

## Run the interface locally

```powershell
npm.cmd install
npm.cmd run dev
```

Without Firebase configuration, the teacher workspace runs in **local authoring mode**. It can create classes and drafts in this browser, import questions from Word-style text or CSV, validate answer keys, export CSV/JSON backups, and restore them after reload. It does not create sample students or scores, does not synchronize between devices, and cannot publish an assessment.

### Fast authoring format

Paste one question and its four choices per block, then enter the key as `1A 2C 3B`:

```text
Câu 1. Lực kéo về hướng về đâu?
A. Vị trí cân bằng
B. Biên dương
C. Biên âm
D. Theo vận tốc
```

Alternatively, import a UTF-8 CSV with the exact header `topic,prompt,A,B,C,D,answer`. The editor rejects incomplete questions rather than publishing ambiguous content.

## Connect Firebase for a real deployment

1. Create a Firebase project, enable Email/Password Authentication, and create a Cloud Firestore database.
2. Deploy [firestore.rules](firestore.rules) in the Firebase console before allowing users into the app.
3. Copy `.env.example` to `.env.local` and set the public `VITE_FIREBASE_*` values from Firebase Web App settings.
4. In Vercel, add `FIREBASE_SERVICE_ACCOUNT_JSON` as a server-only environment variable using a Firebase Admin service-account JSON. Add `GEMINI_API_KEY` and `GEMINI_MODEL=gemini-2.5-flash` as server-only variables too.
5. Use Vercel for the frontend and API functions. The API endpoints verify Firebase ID tokens; do not call them without an authenticated client.

Firebase Web configuration is public app configuration, not a secret. The Gemini key and Firebase Admin service-account JSON are secrets and must never have a `VITE_` prefix or enter source control.

## API boundaries

| Endpoint | Caller | What it protects |
| --- | --- | --- |
| `POST /api/grade-attempt` | Student member | Reads private keys, grades once, returns no keys |
| `POST /api/ai-insight` | Teacher member | Rebuilds dashboard on server, writes a review-required draft |
| `POST /api/approve-insight` | Teacher member | Stores the teacher-approved final insight |
| `POST /api/student-insight` | Teacher member | Reads one submitted attempt and writes a review-required individual draft |
| `POST /api/approve-student-insight` | Teacher member | Stores the teacher-approved individual assessment |
| `POST /api/teacher-workspace` | Teacher member | Lists classes, saves drafts, atomically publishes answer-separated assessments, loads real attempts, and updates class settings |
| `POST /api/student-workspace` | Student member | Joins by code, starts server-timed attempts, lists only joined classes and published assessments, and serves no answer keys |

## Verification

```powershell
npm.cmd test
npm.cmd run test:coverage
npm.cmd run test:e2e
npm.cmd run lint
npm.cmd run build
```

The suite covers answer-key separation, frozen assessment versions, deterministic grading, draft and workspace authorization, input and body-size boundaries, local persistence conflict protection, and a browser flow that creates, imports, saves, and reloads a teacher draft. The current test coverage is 90.02% lines and 84.53% branches.
