import { randomInt, randomUUID } from 'node:crypto'
import { requireFirebaseUser } from './firebase-admin.js'
import { validateAssessmentDraft } from '../src/assessment-draft.js'

export const config = { api: { bodyParser: { sizeLimit: '256kb' } } }
const validId = (value) => typeof value === 'string' && /^[A-Za-z0-9_-]{3,80}$/.test(value)
const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const nameOf = (value) => typeof value === 'string' && value.trim().length >= 2 && value.trim().length <= 80 ? value.trim() : null
const settings = (data) => ({ name: data.name, joinCode: data.joinCode ?? '', archived: data.archived === true })
const failure = (status, code) => Object.assign(new Error(code), { status, code })
const dateOrNull = (value) => value === null || value === undefined ? null : typeof value === 'string' && Number.isFinite(Date.parse(value)) ? new Date(value).toISOString() : undefined
const safeEvidence = (value) => Array.isArray(value) ? value.filter((item) => typeof item === 'string' && item.length > 0 && item.length <= 180).slice(0, 4) : []

function assignmentOf(value) {
  if (!object(value) || Object.keys(value).some((key) => !['opensAt', 'closesAt'].includes(key))) return null
  const opensAt = dateOrNull(value.opensAt)
  const closesAt = dateOrNull(value.closesAt)
  if (opensAt === undefined || closesAt === undefined || (opensAt && closesAt && Date.parse(closesAt) <= Date.parse(opensAt))) return null
  return { opensAt, closesAt }
}

async function settingsWithLegacyCode(db, ref, data) {
  const current = settings(data)
  if (current.joinCode) return current
  const classId = ref.id ?? ref.path?.split('/').at(-1)
  if (!validId(classId)) return current
  const codes = await db.collection('joinCodes').where('classId', '==', classId).get()
  return { ...current, joinCode: codes.docs.find((doc) => doc.data().role === 'student')?.id ?? '' }
}

function validateDraft(input) {
  if (!object(input) || input.status !== 'draft' || (input.id !== undefined && !validId(input.id))) return null
  // Guard coercion and prototype keys before the shared validator builds its key map.
  if (!Array.isArray(input.questions) || input.questions.some((q) => !object(q) || typeof q.id !== 'string' || ['__proto__', 'constructor', 'prototype'].includes(q.id))) return null
  const validated = validateAssessmentDraft(input)
  return validated && {
    title: validated.title, durationMinutes: validated.durationMinutes, status: 'draft',
    questions: validated.studentQuestions.map((q) => ({ ...q, correctChoice: validated.answerKeys[q.id] })),
  }
}

function validateInput(body) {
  if (!object(body)) return null
  const { action, classId } = body
  if (action === 'list') return { action }
  if (action === 'create-class') return nameOf(body.name) && { action, name: nameOf(body.name) }
  if (!validId(classId)) return null
  if (action === 'load') return { action, classId }
  if (action === 'update-class') return nameOf(body.name) && typeof body.archived === 'boolean' && { action, classId, name: nameOf(body.name), archived: body.archived }
  if (action === 'publish' || action === 'results') return validId(body.assessmentId) && { action, classId, assessmentId: body.assessmentId }
  if (action === 'update-assignment') {
    const assignment = assignmentOf(body.assignment)
    return validId(body.assessmentId) && assignment && { action, classId, assessmentId: body.assessmentId, assignment }
  }
  if (action === 'student-insight') return validId(body.assessmentId) && validId(body.studentId) && { action, classId, assessmentId: body.assessmentId, studentId: body.studentId }
  if (action === 'save-assessment') {
    const draft = validateDraft(body.draft)
    return draft && { action, classId, draft, assessmentId: body.draft.id ?? randomUUID() }
  }
  return null
}

async function authorize(user, classId, read) {
  const member = await read(user.db.doc(`classes/${classId}/members/${user.uid}`))
  if (!member.exists || member.data()?.role !== 'teacher') throw failure(403, 'TEACHER_ACCESS_REQUIRED')
}

async function requireTeacherProfile(user) {
  const profile = await user.db.doc(`profiles/${user.uid}`).get()
  if (!profile.exists || profile.data()?.role !== 'teacher') throw failure(403, 'TEACHER_ACCESS_REQUIRED')
}

async function loadWorkspace(user, classId) {
  await authorize(user, classId, (ref) => ref.get())
  const ref = user.db.doc(`classes/${classId}`)
  const classroom = await ref.get()
  if (!classroom.exists) throw failure(404, 'CLASS_NOT_FOUND')
  const [drafts, members] = await Promise.all([
    ref.collection('assessmentDrafts').get(), ref.collection('members').where('role', '==', 'student').get(),
  ])
  return {
    assessments: drafts.docs.map((doc) => {
      const data = doc.data()
      const assignment = assignmentOf(data.assignment)
      return { id: doc.id, title: data.title, durationMinutes: data.durationMinutes, status: data.status,
        questions: data.questions.map(({ id, topic, prompt, choices, correctChoice }) => ({ id, topic, prompt, choices, correctChoice })),
        ...(assignment ? { assignment } : {}) }
    }),
    students: members.docs.map((doc) => ({ id: doc.id, name: doc.data().displayName || 'Học sinh' })),
    settings: await settingsWithLegacyCode(user.db, ref, classroom.data()),
  }
}

async function createClass(user, name, inviteCode) {
  const classId = randomUUID()
  const ref = user.db.doc(`classes/${classId}`)
  const createdAt = new Date().toISOString()
  for (let attempt = 0; attempt < 8; attempt++) {
    const joinCode = inviteCode()
    const codeRef = user.db.doc(`joinCodes/${joinCode}`)
    const created = await user.db.runTransaction(async (tx) => {
      if ((await tx.get(codeRef)).exists) return false
      tx.create(ref, { name, teacherId: user.uid, ownerId: user.uid, joinCode, archived: false, createdAt })
      tx.create(ref.collection('members').doc(user.uid), { role: 'teacher', displayName: user.uid, joinedAt: createdAt })
      tx.create(codeRef, { classId, role: 'student', createdBy: user.uid, createdAt })
      return true
    })
    if (created) return { classId, joinCode }
  }
  throw failure(503, 'INVITE_CODE_UNAVAILABLE')
}

async function loadResults(user, { classId, assessmentId }, now) {
  await authorize(user, classId, (ref) => ref.get())
  const ref = user.db.doc(`classes/${classId}/assessments/${assessmentId}`)
  const assessment = await ref.get()
  if (!assessment.exists) throw failure(404, 'ASSESSMENT_NOT_FOUND')
  const refData = assessment.data()
  const [attempts, sessions, insight] = await Promise.all([ref.collection('attempts').get(), ref.collection('attemptSessions').get(), user.db.doc(`classes/${classId}/insights/${assessmentId}`).get()])
  const submittedIds = new Set(attempts.docs.map((doc) => doc.id))
  const durationMs = Number(refData.durationMinutes) * 60_000
  const progress = sessions.docs.filter((doc) => !submittedIds.has(doc.id)).map((doc) => {
    const startedAt = Date.parse(doc.data()?.startedAt)
    return { studentId: doc.id, status: Number.isFinite(startedAt) && Number.isFinite(durationMs) && now() <= startedAt + durationMs ? 'in_progress' : 'expired' }
  })
  return { attempts: attempts.docs.map((doc) => {
    const { answers, scorePercent, correct, incorrect, unanswered, topicStats, durationSeconds } = doc.data()
    return { studentId: doc.id, answers, scorePercent, correct, incorrect, unanswered, topicStats, durationSeconds }
  }), progress, insight: insight.exists ? { draft: insight.data().draft ?? '', approvedDraft: insight.data().approvedDraft ?? '', evidence: safeEvidence(insight.data().evidence), status: insight.data().status } : null }
}

async function loadStudentInsight(user, { classId, assessmentId, studentId }) {
  await authorize(user, classId, (ref) => ref.get())
  const student = await user.db.doc(`classes/${classId}/members/${studentId}`).get()
  if (!student.exists || student.data()?.role !== 'student') throw failure(404, 'STUDENT_NOT_FOUND')
  const insight = await user.db.doc(`classes/${classId}/studentInsights/${studentId}/assessments/${assessmentId}`).get()
  return { insight: insight.exists ? { draft: insight.data().draft ?? '', approvedDraft: insight.data().approvedDraft ?? '', evidence: safeEvidence(insight.data().evidence), status: insight.data().status } : null }
}

async function changeWorkspace(user, input) {
  const { classId, assessmentId, action } = input
  const ref = user.db.doc(`classes/${classId}`)
  return user.db.runTransaction(async (tx) => {
    await authorize(user, classId, (doc) => tx.get(doc))
    const classroom = await tx.get(ref)
    if (!classroom.exists) throw failure(404, 'CLASS_NOT_FOUND')
    if (classroom.data().archived === true && action !== 'update-class') throw failure(409, 'CLASS_ARCHIVED')
    if (action === 'update-class') {
      tx.set(ref, { name: input.name, archived: input.archived }, { merge: true })
      return { settings: settings({ ...classroom.data(), name: input.name, archived: input.archived }) }
    }
    const draftRef = ref.collection('assessmentDrafts').doc(assessmentId)
    const saved = await tx.get(draftRef)
    const publicRef = ref.collection('assessments').doc(assessmentId)
    if (action === 'update-assignment') {
      if (!saved.exists || saved.data().status !== 'published' || !(await tx.get(publicRef)).exists) throw failure(404, 'ASSESSMENT_NOT_FOUND')
      tx.set(publicRef, { assignment: input.assignment }, { merge: true })
      tx.set(draftRef, { assignment: input.assignment }, { merge: true })
      return { assignment: input.assignment }
    }
    if (saved.exists && saved.data().status !== 'draft') throw failure(409, 'ASSESSMENT_LOCKED')
    if ((await tx.get(publicRef)).exists) throw failure(409, 'ASSESSMENT_LOCKED')
    if (action === 'save-assessment') {
      tx.set(draftRef, { ...input.draft, id: assessmentId })
      return { assessmentId }
    }
    if (!saved.exists) throw failure(404, 'ASSESSMENT_NOT_FOUND')
    const draft = validateDraft(saved.data())
    if (!draft) throw failure(409, 'INVALID_SAVED_ASSESSMENT')
    const { studentQuestions, answerKeys } = validateAssessmentDraft(draft)
    const publishedAt = new Date().toISOString()
    tx.create(publicRef, { id: assessmentId, title: draft.title, durationMinutes: draft.durationMinutes, questions: studentQuestions, status: 'published', assignment: { opensAt: null, closesAt: null }, publishedAt, publishedBy: user.uid })
    tx.create(ref.collection('answerKeys').doc(assessmentId), { assessmentId, answerKeys, createdAt: publishedAt })
    tx.set(draftRef, { ...draft, id: assessmentId, status: 'published', assignment: { opensAt: null, closesAt: null } })
    return { assessmentId }
  })
}

export function createTeacherWorkspaceHandler({ authenticate = requireFirebaseUser, now = Date.now, inviteCode = () => `CURIO-${Array.from({ length: 6 }, () => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'[randomInt(36)]).join('')}` } = {}) {
  // ponytail: per-process limits; use shared storage for a multi-instance global quota.
  const requests = new Map()
  function allowed(uid) {
    const time = now()
    for (const [key, entry] of requests) if (entry.until <= time) requests.delete(key)
    const entry = requests.get(uid)
    if (entry?.count >= 30 || (!entry && requests.size >= 1000)) return false
    requests.set(uid, { count: (entry?.count ?? 0) + 1, until: entry?.until ?? time + 60_000 })
    return true
  }
  return async function handler(request, response) {
    response.setHeader('Cache-Control', 'no-store')
    if (request.method !== 'POST') {
      response.setHeader('Allow', 'POST')
      return response.status(405).json({ error: 'METHOD_NOT_ALLOWED' })
    }
    try {
      const user = await authenticate(request)
      if (!user) return response.status(401).json({ error: 'AUTHENTICATION_REQUIRED' })
      if (!allowed(user.uid)) return response.status(429).json({ error: 'RATE_LIMITED' })
      if (Buffer.byteLength(JSON.stringify(request.body) ?? '') > 256 * 1024) return response.status(413).json({ error: 'REQUEST_TOO_LARGE' })
      const input = validateInput(request.body)
      if (!input) return response.status(400).json({ error: 'INVALID_REQUEST' })
      if (input.action === 'list') {
        const result = await user.db.collection('classes').where('ownerId', '==', user.uid).get()
        const classes = await Promise.all(result.docs.map(async (doc) => ({ id: doc.id, ...await settingsWithLegacyCode(user.db, doc, doc.data()) })))
        return response.status(200).json({ classes })
      }
      if (input.action === 'create-class') {
        await requireTeacherProfile(user)
        return response.status(201).json(await createClass(user, input.name, inviteCode))
      }
      if (input.action === 'results') return response.status(200).json(await loadResults(user, input, now))
      if (input.action === 'student-insight') return response.status(200).json(await loadStudentInsight(user, input))
      const result = input.action === 'load' ? await loadWorkspace(user, input.classId) : await changeWorkspace(user, input)
      return response.status(200).json(result)
    } catch (error) {
      const safe = ['TEACHER_ACCESS_REQUIRED', 'CLASS_NOT_FOUND', 'CLASS_ARCHIVED', 'ASSESSMENT_LOCKED', 'ASSESSMENT_NOT_FOUND', 'STUDENT_NOT_FOUND', 'INVALID_SAVED_ASSESSMENT', 'INVITE_CODE_UNAVAILABLE'].includes(error?.code)
      return response.status(safe ? error.status : 500).json({ error: safe ? error.code : 'TEACHER_WORKSPACE_UNAVAILABLE' })
    }
  }
}

export default createTeacherWorkspaceHandler()
