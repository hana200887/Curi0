import assert from 'node:assert/strict'
import test from 'node:test'
import { createStudentWorkspaceHandler } from '../api/student-workspace.js'

function fixture(extra = {}, options = {}) {
  const defaults = {
    'classes/class1': { name: '11A1', archived: false },
    'joinCodes/CURIO-ABC123': { classId: 'class1', role: 'student' },
    'classes/class1/members/student1': { role: 'student', displayName: 'Lan' },
    'studentClasses/student1/classes/class1': { classId: 'class1', name: '11A1' },
    'classes/class1/assessments/quiz1': { id: 'quiz1', title: 'Kiểm tra cơ học', durationMinutes: 20, status: 'published', questions: [{ id: 'q1', topic: 'Cơ học', prompt: 'Lực hướng về đâu?', choices: ['Cân bằng', 'Biên dương', 'Biên âm', 'Vận tốc'] }] },
    'classes/class1/assessments/quiz1/attempts/student1': { scorePercent: 100, correct: 1, incorrect: 0, unanswered: 0, durationSeconds: 40, topicStats: [{ topic: 'Cơ học', correct: 1, total: 1, percent: 100 }], answers: { q1: 'A' } },
    ...extra,
  }
  if (options.withoutAttempt) delete defaults['classes/class1/assessments/quiz1/attempts/student1']
  let documents = new Map(Object.entries(defaults))
  const reads = []
  const snapshot = (path) => ({ id: path.split('/').at(-1), exists: documents.has(path), data: () => structuredClone(documents.get(path)) })
  const doc = (path) => ({ path, collection: name => collection(`${path}/${name}`), get: async () => { reads.push(path); return snapshot(path) } })
  const collection = (path, filters = []) => ({ doc: id => doc(`${path}/${id}`), where: (field, op, value) => collection(path, [...filters, [field, value]]), get: async () => ({ docs: [...documents.keys()].filter(key => key.startsWith(`${path}/`) && key.split('/').length === path.split('/').length + 1 && filters.every(([field, value]) => documents.get(key)[field] === value)).map(snapshot) }) })
  const db = { doc, collection, runTransaction: async (fn) => {
    const writes = []
    const output = await fn({ get: ref => ref.get(), set: (ref, data, opts) => writes.push([ref.path, data, opts]) })
    documents = new Map([...documents, ...writes.map(([path, data, opts]) => [path, structuredClone(opts?.merge ? { ...documents.get(path), ...data } : data)])])
    return output
  } }
  const handler = createStudentWorkspaceHandler({ authenticate: async () => options.unauthenticated ? null : { uid: options.uid ?? 'student1', db }, now: options.now ?? (() => Date.parse('2026-09-09T08:00:00.000Z')) })
  const call = async (body, method = 'POST') => { const response = { statusCode: 200, setHeader() {}, status(statusCode) { this.statusCode = statusCode; return this }, json(body) { this.body = body; return this } }; await handler({ method, body }, response); return response }
  return { call, reads, data: path => documents.get(path) }
}

test('student workspace authorizes before class reads and rejects invalid requests', async () => {
  const blocked = fixture({}, { uid: 'teacher1' })
  assert.equal((await blocked.call({ action: 'load', classId: 'class1' })).statusCode, 403)
  assert.deepEqual(blocked.reads, ['classes/class1/members/teacher1'])
  const anonymous = fixture({}, { unauthenticated: true })
  assert.equal((await anonymous.call({ action: 'list' })).statusCode, 401)
  assert.equal((await anonymous.call({}, 'GET')).statusCode, 405)
  assert.equal((await fixture().call({ action: 'join', joinCode: 'CURIO-INVALID', displayName: 'Lan' })).statusCode, 400)
})

test('student sees only published questions and their own sanitized results', async () => {
  const f = fixture({ 'classes/class1/assessments/hidden': { status: 'draft', questions: [{ correctChoice: 'B' }] }, 'classes/class1/answerKeys/quiz1': { answerKeys: { q1: 'A' } } })
  const list = await f.call({ action: 'list' })
  assert.deepEqual(list.body.classes, [{ id: 'class1', name: '11A1' }])
  const load = await f.call({ action: 'load', classId: 'class1' })
  assert.deepEqual(load.body.assessments, [{ id: 'quiz1', title: 'Kiểm tra cơ học', durationMinutes: 20, assignment: { opensAt: null, closesAt: null }, attempt: { scorePercent: 100, correct: 1, incorrect: 0, unanswered: 0, durationSeconds: 40, topicStats: [{ topic: 'Cơ học', correct: 1, total: 1, percent: 100 }] } }])
  const opened = await f.call({ action: 'open', classId: 'class1', assessmentId: 'quiz1' })
  assert.equal(JSON.stringify(opened.body).includes('answerKeys'), false)
  assert.equal(JSON.stringify(opened.body).includes('correctChoice'), false)
  assert.equal(opened.body.attempt.scorePercent, 100)
})

test('joining writes a student membership and enrollment but never changes a teacher role', async () => {
  const f = fixture({}, { uid: 'newstudent' })
  assert.equal((await f.call({ action: 'join', joinCode: 'CURIO-ABC123', displayName: 'Minh' })).statusCode, 200)
  assert.deepEqual(f.data('classes/class1/members/newstudent'), { role: 'student', displayName: 'Minh' })
  assert.deepEqual(f.data('studentClasses/newstudent/classes/class1'), { classId: 'class1', name: '11A1' })
  const teacher = fixture({ 'classes/class1/members/teacher1': { role: 'teacher', displayName: 'Mai' } }, { uid: 'teacher1' })
  assert.equal((await teacher.call({ action: 'join', joinCode: 'CURIO-ABC123', displayName: 'Mai' })).statusCode, 409)
})

test('opening an unsubmitted assessment creates one server-timed session', async () => {
  const f = fixture({}, { withoutAttempt: true })
  const opened = await f.call({ action: 'open', classId: 'class1', assessmentId: 'quiz1' })

  assert.equal(opened.statusCode, 200)
  assert.equal(opened.body.assessment.id, 'quiz1')
  assert.ok(Date.parse(opened.body.startedAt))
  assert.ok(Date.parse(opened.body.deadlineAt) > Date.parse(opened.body.startedAt))
  assert.equal(f.data('classes/class1/assessments/quiz1/attemptSessions/student1').startedBy, 'student1')
})

test('student saves answers to their own active server session', async () => {
  const f = fixture({}, { withoutAttempt: true })
  await f.call({ action: 'open', classId: 'class1', assessmentId: 'quiz1' })
  const saved = await f.call({ action: 'save', classId: 'class1', assessmentId: 'quiz1', answers: { q1: 'B' }, revision: 1 })

  assert.equal(saved.statusCode, 200)
  assert.deepEqual(f.data('classes/class1/assessments/quiz1/attemptSessions/student1').answers, { q1: 'B' })
  assert.equal(f.data('classes/class1/assessments/quiz1/attemptSessions/student1').answerRevision, 1)
})

test('student cannot start an assessment outside its assigned window', async () => {
  const f = fixture({ 'classes/class1/assessments/quiz1': { id: 'quiz1', title: 'Kiểm tra cơ học', durationMinutes: 20, status: 'published', assignment: { opensAt: '2026-09-09T09:00:00.000Z', closesAt: '2026-09-09T10:00:00.000Z' }, questions: [{ id: 'q1', topic: 'Cơ học', prompt: 'Lực hướng về đâu?', choices: ['Cân bằng', 'Biên dương', 'Biên âm', 'Vận tốc'] }] } }, { withoutAttempt: true })

  assert.equal((await f.call({ action: 'open', classId: 'class1', assessmentId: 'quiz1' })).statusCode, 409)
})

test('expired sessions reject answer changes and preserve saved evidence', async () => {
  let time = Date.parse('2026-09-09T08:00:00.000Z')
  const f = fixture({}, { withoutAttempt: true, now: () => time })
  await f.call({ action: 'open', classId: 'class1', assessmentId: 'quiz1' })
  time += 20 * 60_000
  const response = await f.call({ action: 'save', classId: 'class1', assessmentId: 'quiz1', answers: { q1: 'A' }, revision: 1 })
  assert.equal(response.statusCode, 409)
  assert.deepEqual(f.data('classes/class1/assessments/quiz1/attemptSessions/student1').answers, {})
})

test('saving unknown question ids is rejected', async () => {
  const f = fixture({}, { withoutAttempt: true })
  await f.call({ action: 'open', classId: 'class1', assessmentId: 'quiz1' })
  assert.equal((await f.call({ action: 'save', classId: 'class1', assessmentId: 'quiz1', answers: { unknown: 'A' }, revision: 1 })).statusCode, 400)
})
