import assert from 'node:assert/strict'
import test from 'node:test'
import { createGradeAttemptHandler } from '../api/grade-attempt.js'

function fixture({ startedAt = '2026-09-09T00:00:00.000Z', now = Date.parse('2026-09-09T00:01:00.000Z'), closesAt = null } = {}) {
  let documents = new Map(Object.entries({
    'classes/class1': { archived: false },
    'classes/class1/members/student1': { role: 'student' },
    'classes/class1/assessments/quiz1': { status: 'published', durationMinutes: 20, assignment: { opensAt: null, closesAt }, questions: [{ id: 'q1', topic: 'Cơ học', prompt: 'Lực kéo về hướng về đâu?', choices: ['Cân bằng', 'Biên dương', 'Biên âm', 'Vận tốc'] }] },
    'classes/class1/answerKeys/quiz1': { answerKeys: { q1: 'A' } },
    ...(startedAt ? { 'classes/class1/assessments/quiz1/attemptSessions/student1': { startedAt } } : {}),
  }))
  const snapshot = (path) => ({ id: path.split('/').at(-1), exists: documents.has(path), data: () => structuredClone(documents.get(path)) })
  const doc = (path) => ({ path, collection: (name) => collection(`${path}/${name}`), get: async () => snapshot(path) })
  const collection = (path) => ({ doc: (id) => doc(`${path}/${id}`) })
  const db = {
    doc,
    getAll: async (...refs) => Promise.all(refs.map((ref) => ref.get())),
    runTransaction: async (work) => {
      const writes = []
      const result = await work({ get: (ref) => ref.get(), set: (ref, value) => writes.push([ref.path, value]) })
      documents = new Map([...documents, ...writes.map(([path, value]) => [path, structuredClone(value)])])
      return result
    },
  }
  const handler = createGradeAttemptHandler({ authenticate: async () => ({ uid: 'student1', db }), now: () => now })
  const call = async (body) => {
    const response = { statusCode: 200, setHeader() {}, status(code) { this.statusCode = code; return this }, json(body) { this.body = body; return this } }
    await handler({ method: 'POST', body, headers: {} }, response)
    return response
  }
  return { call, data: (path) => documents.get(path) }
}

test('server derives the submitted duration from the started session', async () => {
  const f = fixture()
  const result = await f.call({ classId: 'class1', assessmentId: 'quiz1', answers: { q1: 'A' }, durationSeconds: 1 })

  assert.equal(result.statusCode, 200)
  assert.equal(result.body.result.durationSeconds, 60)
  assert.equal(result.body.result.scorePercent, 100)
  assert.equal(f.data('classes/class1/assessments/quiz1/attempts/student1').answers.q1, 'A')
})

test('grading uses the server-saved answers instead of a manipulated submit payload', async () => {
  const f = fixture({})
  const session = f.data('classes/class1/assessments/quiz1/attemptSessions/student1')
  session.answers = { q1: 'B' }
  session.answerRevision = 1
  const result = await f.call({ classId: 'class1', assessmentId: 'quiz1', answers: { q1: 'A' }, durationSeconds: 0 })

  assert.equal(result.statusCode, 200)
  assert.equal(result.body.result.scorePercent, 0)
  assert.equal(f.data('classes/class1/assessments/quiz1/attempts/student1').answers.q1, 'B')
})

test('grading requires a started session and rejects a late submission', async () => {
  const missing = fixture({ startedAt: '' })
  const late = fixture({ now: Date.parse('2026-09-09T00:22:01.000Z') })
  const body = { classId: 'class1', assessmentId: 'quiz1', answers: { q1: 'A' }, durationSeconds: 1 }

  assert.equal((await missing.call(body)).statusCode, 409)
  assert.equal((await late.call(body)).statusCode, 409)
})

test('grading rejects a submission after the teacher closing deadline', async () => {
  const f = fixture({ now: Date.parse('2026-09-09T00:05:01.000Z'), closesAt: '2026-09-09T00:05:00.000Z' })

  const result = await f.call({ classId: 'class1', assessmentId: 'quiz1', answers: { q1: 'A' }, durationSeconds: 1 })

  assert.equal(result.statusCode, 409)
  assert.equal(result.body.error, 'ASSESSMENT_CLOSED')
})
