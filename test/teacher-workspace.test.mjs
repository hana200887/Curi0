import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile, readdir } from 'node:fs/promises'
import { createTeacherWorkspaceHandler } from '../api/teacher-workspace.js'

const draft = { title: 'Fractions quiz', durationMinutes: 20, status: 'draft', questions: [{ id: 'q1', topic: 'Math', prompt: 'What is one plus one?', choices: ['1', '2', '3', '4'], correctChoice: 'B' }] }

function fixture(extra = {}, options = {}) {
  let documents = new Map(Object.entries({
    'profiles/teacher1': { role: 'teacher' },
    'profiles/student1': { role: 'student' },
    'classes/class1': { teacherId: 'teacher1', ownerId: 'teacher1', name: 'Math', joinCode: 'CURIO-ABC123', archived: false },
    'classes/class1/members/teacher1': { role: 'teacher' },
    'classes/class1/members/student1': { role: 'student', displayName: 'Student', private: 'hidden' },
    ...extra,
  }))
  const reads = []
  const queries = []
  const snapshot = (path) => ({ id: path.split('/').at(-1), exists: documents.has(path), data: () => structuredClone(documents.get(path)) })
  const collection = (path, filters = []) => ({
    doc: (id) => doc(`${path}/${id}`),
    where: (field, op, value) => { queries.push([path, field, op, value]); return collection(path, [...filters, [field, value]]) },
    get: async () => {
      reads.push(path)
      return { docs: [...documents.keys()].filter((key) => key.startsWith(`${path}/`) && key.split('/').length === path.split('/').length + 1 && filters.every(([field, value]) => documents.get(key)[field] === value)).map(snapshot) }
    },
  })
  const doc = (path) => ({ path, collection: (name) => collection(`${path}/${name}`), get: async () => { reads.push(path); return snapshot(path) } })
  let queue = Promise.resolve()
  const db = {
    doc, collection,
    runTransaction: (fn) => {
      const work = queue.then(async () => {
        const writes = []
        const result = await fn({
          get: async (ref) => { assert.equal(writes.length, 0, 'all reads precede writes'); return ref.get() },
          set: (ref, data, opts) => writes.push([ref.path, data, opts]),
          create: (ref, data) => { assert.equal(documents.has(ref.path), false); writes.push([ref.path, data]) },
        })
        if (options.failCommit) throw new Error('private credential details')
        documents = new Map([...documents, ...writes.map(([path, data, opts]) => [path, structuredClone(opts?.merge ? { ...documents.get(path), ...data } : data)])])
        return result
      })
      queue = work.catch(() => {})
      return work
    },
  }
  const handler = createTeacherWorkspaceHandler({ authenticate: async () => options.unauthenticated ? null : { uid: options.uid ?? 'teacher1', db }, ...options })
  const call = async (body, method = 'POST') => {
    const response = { statusCode: 200, headers: {}, setHeader(key, value) { this.headers[key] = value }, status(value) { this.statusCode = value; return this }, json(value) { this.body = value; return this } }
    await handler({ method, body, headers: {} }, response)
    return response
  }
  return { call, reads, queries, data: (path) => documents.get(path) }
}

test('authentication and method gates do not read the database', async () => {
  const f = fixture({}, { unauthenticated: true })
  assert.equal((await f.call({ action: 'list' })).statusCode, 401)
  assert.equal((await f.call({}, 'GET')).statusCode, 405)
  assert.deepEqual(f.reads, [])
})

test('list scopes query to ownerId and exposes only class settings', async () => {
  const f = fixture({ 'classes/other': { teacherId: 'other', name: 'Private' } })
  assert.deepEqual((await f.call({ action: 'list' })).body, { classes: [{ id: 'class1', name: 'Math', joinCode: 'CURIO-ABC123', archived: false }] })
  assert.deepEqual(f.queries, [['classes', 'ownerId', '==', 'teacher1']])
})

test('load authorizes membership before any class content reads', async () => {
  for (const action of ['load', 'save-assessment', 'publish', 'update-class', 'results']) {
    const f = fixture({}, { uid: 'student1' })
    assert.equal((await f.call({ action, classId: 'class1', draft, assessmentId: 'quiz1', name: 'New name', archived: true })).statusCode, 403)
    assert.deepEqual(f.reads, ['classes/class1/members/student1'])
  }
})

test('save then load returns sanitized teacher questions and student names', async () => {
  const f = fixture()
  const saved = await f.call({ action: 'save-assessment', classId: 'class1', draft: { ...draft, private: 'discard' } })
  assert.equal(saved.statusCode, 200)
  const id = saved.body.assessmentId
  assert.ok(id)
  assert.equal(f.data(`classes/class1/assessmentDrafts/${id}`).private, undefined)
  assert.equal(f.data(`classes/class1/assessments/${id}`), undefined)
  const loaded = await f.call({ action: 'load', classId: 'class1' })
  assert.deepEqual(loaded.body, { assessments: [{ ...draft, id }], students: [{ id: 'student1', name: 'Student' }], settings: { name: 'Math', joinCode: 'CURIO-ABC123', archived: false } })
  assert.equal((await f.call({ action: 'save-assessment', classId: 'class1', draft: { ...draft, id, title: 'Updated quiz' } })).statusCode, 200)
})

test('publish uses saved draft, atomically splits keys and locks editing', async () => {
  const f = fixture({ 'classes/class1/assessmentDrafts/quiz1': { ...draft, id: 'quiz1' } })
  const result = await f.call({ action: 'publish', classId: 'class1', assessmentId: 'quiz1' })
  assert.equal(result.statusCode, 200)
  const published = f.data('classes/class1/assessments/quiz1')
  assert.equal(published.questions[0].correctChoice, undefined)
  assert.equal(JSON.stringify(published).includes('answerKeys'), false)
  assert.deepEqual(f.data('classes/class1/answerKeys/quiz1').answerKeys, { q1: 'B' })
  assert.equal(f.data('classes/class1/assessmentDrafts/quiz1').status, 'published')
  assert.equal((await f.call({ action: 'save-assessment', classId: 'class1', draft: { ...draft, id: 'quiz1' } })).statusCode, 409)
  assert.equal((await f.call({ action: 'publish', classId: 'class1', assessmentId: 'quiz1' })).statusCode, 409)
})

test('teacher can set a valid opening and closing window on a published assessment', async () => {
  const f = fixture({ 'classes/class1/assessmentDrafts/quiz1': { ...draft, id: 'quiz1' } })
  await f.call({ action: 'publish', classId: 'class1', assessmentId: 'quiz1' })
  const assignment = { opensAt: '2026-09-10T08:00:00.000Z', closesAt: '2026-09-10T09:00:00.000Z' }
  const updated = await f.call({ action: 'update-assignment', classId: 'class1', assessmentId: 'quiz1', assignment })

  assert.equal(updated.statusCode, 200)
  assert.deepEqual(f.data('classes/class1/assessments/quiz1').assignment, assignment)
  assert.deepEqual(f.data('classes/class1/assessmentDrafts/quiz1').assignment, assignment)
  assert.equal((await f.call({ action: 'update-assignment', classId: 'class1', assessmentId: 'quiz1', assignment: { ...assignment, closesAt: '2026-09-10T07:00:00.000Z' } })).statusCode, 400)
})

test('failed transaction publishes nothing and exposes no internal error', async () => {
  const f = fixture({ 'classes/class1/assessmentDrafts/quiz1': draft }, { failCommit: true })
  const result = await f.call({ action: 'publish', classId: 'class1', assessmentId: 'quiz1' })
  assert.equal(result.statusCode, 500)
  assert.equal(JSON.stringify(result.body).includes('credential'), false)
  assert.equal(f.data('classes/class1/assessments/quiz1'), undefined)
  assert.equal(f.data('classes/class1/answerKeys/quiz1'), undefined)
  assert.equal(f.data('classes/class1/assessmentDrafts/quiz1').status, 'draft')
})

test('create uses compatible schema and retries occupied invite codes', async () => {
  let n = 0
  const f = fixture({ 'joinCodes/CURIO-ABC123': { classId: 'existing' } }, { inviteCode: () => ++n === 1 ? 'CURIO-ABC123' : 'CURIO-XYZ789' })
  const result = await f.call({ action: 'create-class', name: ' Algebra ' })
  assert.equal(result.statusCode, 201)
  const { classId, joinCode } = result.body
  assert.equal(joinCode, 'CURIO-XYZ789')
  assert.equal(f.data('joinCodes/CURIO-ABC123').classId, 'existing')
  assert.equal(f.data(`classes/${classId}`).teacherId, 'teacher1')
  assert.equal(f.data(`classes/${classId}`).ownerId, 'teacher1')
  assert.equal(f.data(`classes/${classId}/members/teacher1`).role, 'teacher')
  assert.equal(f.data(`joinCodes/${joinCode}`).role, 'student')
  assert.equal(f.data(`classes/${classId}`).archived, false)
})

test('a student profile cannot create a teacher class', async () => {
  const f = fixture({}, { uid: 'student1' })
  assert.equal((await f.call({ action: 'create-class', name: 'Science' })).statusCode, 403)
  assert.equal(f.data('classes/class1').name, 'Math')
})

test('update preserves ownership and invite code', async () => {
  const f = fixture()
  assert.equal((await f.call({ action: 'update-class', classId: 'class1', name: ' Renamed ', archived: true })).statusCode, 200)
  assert.deepEqual(f.data('classes/class1'), { teacherId: 'teacher1', ownerId: 'teacher1', name: 'Renamed', joinCode: 'CURIO-ABC123', archived: true })
})

test('results returns only real attempts and the requested teacher fields', async () => {
  const attempt = { studentId: 'student1', answers: { q1: 'B' }, scorePercent: 100, correct: 1, incorrect: 0, unanswered: 0, topicStats: [], durationSeconds: 20 }
  const f = fixture({ 'classes/class1/assessments/quiz1': { status: 'published' }, 'classes/class1/assessments/quiz1/attempts/student1': { ...attempt, private: 'hidden' } })
  assert.deepEqual((await f.call({ action: 'results', classId: 'class1', assessmentId: 'quiz1' })).body, { attempts: [attempt], progress: [], insight: null })
  assert.equal(f.reads[0], 'classes/class1/members/teacher1')
  assert.equal((await f.call({ action: 'results', classId: 'class1', assessmentId: '../key' })).statusCode, 400)
})

test('results identifies active and expired unsubmitted sessions without exposing answers', async () => {
  const f = fixture({
    'classes/class1/assessments/quiz1': { status: 'published', durationMinutes: 20 },
    'classes/class1/assessments/quiz1/attemptSessions/student1': { startedAt: '2026-09-09T00:00:00.000Z', answers: { q1: 'A' } },
    'classes/class1/assessments/quiz1/attemptSessions/student2': { startedAt: '2026-09-08T23:00:00.000Z', answers: { q1: 'B' } },
  }, { now: () => Date.parse('2026-09-09T00:01:00.000Z') })

  const body = (await f.call({ action: 'results', classId: 'class1', assessmentId: 'quiz1' })).body

  assert.deepEqual(body.progress, [
    { studentId: 'student1', status: 'in_progress' },
    { studentId: 'student2', status: 'expired' },
  ])
})

test('legacy ownerId classes recover their existing invitation on list and load', async () => {
  const f = fixture({ 'classes/class1': { ownerId: 'teacher1', name: 'Legacy' }, 'joinCodes/CURIO-OLD123': { classId: 'class1', role: 'student', createdBy: 'teacher1' } })
  assert.deepEqual((await f.call({ action: 'list' })).body, { classes: [{ id: 'class1', name: 'Legacy', joinCode: 'CURIO-OLD123', archived: false }] })
  assert.equal((await f.call({ action: 'load', classId: 'class1' })).body.settings.joinCode, 'CURIO-OLD123')
})

test('concurrent publishes cannot replace the public assessment', async () => {
  const f = fixture({ 'classes/class1/assessmentDrafts/quiz1': draft })
  const results = await Promise.all([1, 2].map(() => f.call({ action: 'publish', classId: 'class1', assessmentId: 'quiz1' })))
  assert.deepEqual(results.map((r) => r.statusCode).sort(), [200, 409])
})

test('missing data, corrupt drafts and preexisting public assessments fail safely', async () => {
  const f = fixture({ 'classes/class1/assessmentDrafts/bad': { status: 'draft' }, 'classes/class1/assessments/quiz1': { status: 'published' } })
  assert.equal((await f.call({ action: 'publish', classId: 'class1', assessmentId: 'missing' })).statusCode, 404)
  assert.equal((await f.call({ action: 'publish', classId: 'class1', assessmentId: 'bad' })).statusCode, 409)
  assert.equal((await f.call({ action: 'save-assessment', classId: 'class1', draft: { ...draft, id: 'quiz1' } })).statusCode, 409)
  assert.equal((await f.call({ action: 'results', classId: 'class1', assessmentId: 'missing' })).statusCode, 404)
  assert.deepEqual((await f.call({ action: 'results', classId: 'class1', assessmentId: 'quiz1' })).body, { attempts: [], progress: [], insight: null })
  const missing = fixture({ 'classes/missing/members/teacher1': { role: 'teacher' } })
  for (const action of ['load', 'update-class']) assert.equal((await missing.call({ action, classId: 'missing', name: 'Math', archived: false })).statusCode, 404)
})

test('invite retry exhaustion is bounded and auth failures are sanitized', async () => {
  const f = fixture({ 'joinCodes/CURIO-ABC123': {} }, { inviteCode: () => 'CURIO-ABC123' })
  assert.equal((await f.call({ action: 'create-class', name: 'Math' })).statusCode, 503)
  assert.equal(f.reads.filter((path) => path === 'joinCodes/CURIO-ABC123').length, 8)
  const broken = fixture({}, { authenticate: async () => { throw new Error('secret') } })
  assert.deepEqual((await broken.call({ action: 'list' })).body, { error: 'TEACHER_WORKSPACE_UNAVAILABLE' })
})

test('rate limit capacity cannot evict an active user quota', async () => {
  let uid = 'user0'
  const handler = createTeacherWorkspaceHandler({ authenticate: async () => ({ uid }), now: () => 0 })
  const call = async () => {
    const response = { setHeader() {}, status(n) { this.statusCode = n; return this }, json() {} }
    await handler({ method: 'POST', body: {}, headers: {} }, response)
    return response.statusCode
  }
  for (let i = 0; i < 1000; i++) { uid = `user${i}`; assert.equal(await call(), 400) }
  uid = 'overflow'
  assert.equal(await call(), 429)
  uid = 'user0'
  assert.equal(await call(), 400)
})

test('reject invalid objects, identifiers, drafts, status, names and oversized input', async () => {
  const f = fixture()
  for (const body of [null, [], {}, { action: 'unknown' }, { action: 'load', classId: ['class1'] }, { action: 'load', classId: '../class1' }, { action: 'publish', classId: 'class1' }, { action: 'create-class', name: 'x' }, { action: 'update-class', classId: 'class1', name: 'Math', archived: 'false' }, { action: 'save-assessment', classId: 'class1', draft: { ...draft, status: 'published' } }, { action: 'save-assessment', classId: 'class1', draft: { ...draft, id: '../key' } }, { action: 'save-assessment', classId: 'class1', draft: { ...draft, durationMinutes: 1 } }, { action: 'save-assessment', classId: 'class1', draft: { ...draft, questions: [{ ...draft.questions[0], id: '__proto__' }] } }]) {
    assert.equal((await f.call(body)).statusCode, 400, JSON.stringify(body))
  }
  assert.equal((await f.call({ action: 'list', padding: 'x'.repeat(256 * 1024) })).statusCode, 413)
  assert.deepEqual(f.reads, [])
})

test('rate limiter bounds users, rejects bursts and expires entries', async () => {
  let now = 0
  const f = fixture({}, { now: () => now })
  for (let i = 0; i < 30; i++) assert.equal((await f.call({ action: 'list' })).statusCode, 200)
  assert.equal((await f.call({ action: 'list' })).statusCode, 429)
  now = 60_000
  assert.equal((await f.call({ action: 'list' })).statusCode, 200)
})

test('rules keep drafts and all student insight content teacher-only', async () => {
  const rules = await readFile(new URL('../firestore.rules', import.meta.url), 'utf8')
  assert.match(rules, /match \/assessmentDrafts\/\{assessmentId\}\s*\{\s*allow read: if teacher\(classId\);\s*allow write: if false;/)
  assert.match(rules, /match \/studentInsights\/\{userId\}\/\{document=\*\*\}\s*\{\s*allow read: if teacher\(classId\);/)
})

test('Vite bridge executes every public API handler with exact allowlisting and body limits', async () => {
  const { loadConfigFromFile } = await import('vite')
  const loaded = await loadConfigFromFile({ command: 'serve', mode: 'test' })
  const plugin = loaded.config.plugins.find((entry) => entry.name === 'curi0-api')
  assert.ok(plugin)
  let middleware
  plugin.configureServer({ middlewares: { use(fn) { middleware = fn } } })
  const { Readable } = await import('node:stream')
  const invoke = async (url, body = '', method = 'POST') => {
    const request = Object.assign(Readable.from([Buffer.from(body)]), { url, method, headers: {} })
    const response = { statusCode: 200, setHeader() {}, end(value) { this.body = JSON.parse(value) } }
    await middleware(request, response, () => { response.next = true })
    return response
  }
  assert.deepEqual((await invoke('/api/health', '', 'GET')).body, { status: 'ok' })
  for (const file of (await readdir(new URL('../api/', import.meta.url))).filter((name) => name.endsWith('.js') && !['firebase-admin.js', 'health.js', 'create-class.js', 'join-class.js', 'publish-assessment.js'].includes(name))) {
    assert.equal((await invoke(`/api/${file.slice(0, -3)}`, '', 'GET')).statusCode, 405, file)
  }
  assert.equal((await invoke('/api/firebase-admin')).statusCode, 404)
  assert.equal((await invoke('/api/health/extra')).statusCode, 404)
  assert.equal((await invoke('/api/teacher-workspace', 'x'.repeat(256 * 1024 + 1))).statusCode, 413)
  assert.equal((await invoke('/api/teacher-workspace', '{')).statusCode, 400)
  assert.equal((await invoke('/api/teacher-workspace', '{}')).statusCode, 401)
  assert.equal((await invoke('/api/ai-insight', '{"classId":"class1","assessmentId":"quiz1"}')).statusCode, 401)
  assert.equal((await invoke('/src/main.tsx')).next, true)

  const { createServer, request: httpRequest } = await import('node:http')
  const server = createServer((req, res) => middleware(req, res, () => res.end()))
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  try {
    const response = await new Promise((resolve, reject) => {
      const req = httpRequest({ hostname: '127.0.0.1', port: server.address().port, path: '/api/teacher-workspace', method: 'POST' }, (res) => {
        res.resume()
        res.on('end', () => resolve(res.statusCode))
      })
      req.on('error', reject)
      req.end('x'.repeat(256 * 1024 + 1))
    })
    assert.equal(response, 413)
  } finally {
    server.closeAllConnections()
    await new Promise((resolve) => server.close(resolve))
  }
})
