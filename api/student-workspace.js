import { requireFirebaseUser } from './firebase-admin.js'

const idPattern = /^[A-Za-z0-9_-]{3,80}$/
const codePattern = /^CURIO-[A-Z0-9]{6}$/
const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const validId = (value) => typeof value === 'string' && idPattern.test(value)
const nameOf = (value) => typeof value === 'string' && value.trim().length >= 2 && value.trim().length <= 80 ? value.trim() : null
const failure = (status, code) => Object.assign(new Error(code), { status, code })
const validAnswers = (value) => object(value) && Object.entries(value).length <= 50 && Object.entries(value).every(([questionId, choice]) => /^[A-Za-z0-9_-]{1,80}$/.test(questionId) && ['A', 'B', 'C', 'D'].includes(choice))

function inputOf(body) {
  if (!object(body)) return null
  if (body.action === 'list') return { action: 'list' }
  if (body.action === 'join') {
    const joinCode = typeof body.joinCode === 'string' ? body.joinCode.trim().toUpperCase() : ''
    const displayName = nameOf(body.displayName)
    return codePattern.test(joinCode) && displayName ? { action: 'join', joinCode, displayName } : null
  }
  if (!validId(body.classId)) return null
  if (body.action === 'load') return { action: 'load', classId: body.classId }
  if (body.action === 'open' && validId(body.assessmentId)) return { action: 'open', classId: body.classId, assessmentId: body.assessmentId }
  if (body.action === 'save' && validId(body.assessmentId) && validAnswers(body.answers) && Number.isInteger(body.revision) && body.revision >= 1 && body.revision <= 1_000_000_000) return { action: 'save', classId: body.classId, assessmentId: body.assessmentId, answers: body.answers, revision: body.revision }
  return null
}

async function authorize(user, classId) {
  const member = await user.db.doc(`classes/${classId}/members/${user.uid}`).get()
  if (!member.exists || member.data()?.role !== 'student') throw failure(403, 'STUDENT_ACCESS_REQUIRED')
}

function safeAttempt(data) {
  const { scorePercent, correct, incorrect, unanswered, durationSeconds, topicStats } = data
  return { scorePercent, correct, incorrect, unanswered, durationSeconds, topicStats }
}

function publicAssignment(data) {
  const assignment = object(data) ? data : {}
  return {
    opensAt: typeof assignment.opensAt === 'string' && Number.isFinite(Date.parse(assignment.opensAt)) ? assignment.opensAt : null,
    closesAt: typeof assignment.closesAt === 'string' && Number.isFinite(Date.parse(assignment.closesAt)) ? assignment.closesAt : null,
  }
}

function safeFeedback(insight) {
  if (!insight.exists || typeof insight.data()?.approvedDraft !== 'string') return null
  return { text: insight.data().approvedDraft }
}

function sessionAnswers(session) {
  return validAnswers(session?.answers) ? session.answers : {}
}

function requireOpenWindow(assessment, now) {
  const assignment = object(assessment.assignment) ? assessment.assignment : {}
  const opensAt = typeof assignment.opensAt === 'string' ? Date.parse(assignment.opensAt) : NaN
  const closesAt = typeof assignment.closesAt === 'string' ? Date.parse(assignment.closesAt) : NaN
  if (Number.isFinite(opensAt) && now < opensAt) throw failure(409, 'ASSESSMENT_NOT_OPEN')
  if (Number.isFinite(closesAt) && now >= closesAt) throw failure(409, 'ASSESSMENT_CLOSED')
}

async function join(user, { joinCode, displayName }) {
  const codeRef = user.db.doc(`joinCodes/${joinCode}`)
  return user.db.runTransaction(async (tx) => {
    const invitation = await tx.get(codeRef)
    if (!invitation.exists || invitation.data()?.role !== 'student' || !validId(invitation.data().classId)) throw failure(404, 'JOIN_CODE_NOT_FOUND')
    const classRef = user.db.doc(`classes/${invitation.data().classId}`)
    const classroom = await tx.get(classRef)
    if (!classroom.exists || classroom.data().archived === true) throw failure(409, 'CLASS_NOT_AVAILABLE')
    const memberRef = classRef.collection('members').doc(user.uid)
    const member = await tx.get(memberRef)
    if (member.exists && member.data()?.role !== 'student') throw failure(409, 'ROLE_CONFLICT')
    tx.set(memberRef, { role: 'student', displayName }, { merge: true })
    tx.set(user.db.doc(`studentClasses/${user.uid}/classes/${classRef.id ?? invitation.data().classId}`), { classId: invitation.data().classId, name: classroom.data().name })
    return { classId: invitation.data().classId, name: classroom.data().name }
  })
}

async function load(user, classId) {
  await authorize(user, classId)
  const classRef = user.db.doc(`classes/${classId}`)
  const classroom = await classRef.get()
  if (!classroom.exists || classroom.data().archived === true) throw failure(404, 'CLASS_NOT_AVAILABLE')
  const assessments = await classRef.collection('assessments').where('status', '==', 'published').get()
  const data = await Promise.all(assessments.docs.map(async (document) => {
    const attempt = await classRef.collection('assessments').doc(document.id).collection('attempts').doc(user.uid).get()
    const assessment = document.data()
    return { id: document.id, title: assessment.title, durationMinutes: assessment.durationMinutes, assignment: publicAssignment(assessment.assignment), attempt: attempt.exists ? safeAttempt(attempt.data()) : null }
  }))
  return { settings: { name: classroom.data().name }, assessments: data }
}

async function open(user, { classId, assessmentId }, now) {
  await authorize(user, classId)
  const classRef = user.db.doc(`classes/${classId}`)
  const assessmentRef = user.db.doc(`classes/${classId}/assessments/${assessmentId}`)
  const [classroom, assessment, attempt, insight] = await Promise.all([classRef.get(), assessmentRef.get(), assessmentRef.collection('attempts').doc(user.uid).get(), user.db.doc(`classes/${classId}/studentInsights/${user.uid}/assessments/${assessmentId}`).get()])
  if (!classroom.exists || classroom.data().archived === true) throw failure(404, 'CLASS_NOT_AVAILABLE')
  if (!assessment.exists || assessment.data().status !== 'published') throw failure(404, 'ASSESSMENT_NOT_AVAILABLE')
  if (attempt.exists) return { attempt: safeAttempt(attempt.data()), feedback: safeFeedback(insight) }
  const data = assessment.data()
  requireOpenWindow(data, now())
  if (!Array.isArray(data.questions) || data.questions.length < 1 || data.questions.length > 50) throw failure(409, 'ASSESSMENT_CONFIGURATION_ERROR')
  const sessionRef = assessmentRef.collection('attemptSessions').doc(user.uid)
  const session = await user.db.runTransaction(async (tx) => {
    const existing = await tx.get(sessionRef)
    if (existing.exists) return existing.data()
    const startedAt = new Date(now()).toISOString()
    const value = { startedAt, startedBy: user.uid, answers: {}, answerRevision: 0 }
    tx.set(sessionRef, value)
    return value
  })
  const startedAt = Date.parse(session.startedAt)
  if (!Number.isFinite(startedAt)) throw failure(409, 'ASSESSMENT_CONFIGURATION_ERROR')
  return { assessment: { id: assessmentId, title: data.title, durationMinutes: data.durationMinutes, questions: data.questions.map(({ id, topic, prompt, choices }) => ({ id, topic, prompt, choices })) }, startedAt: session.startedAt, deadlineAt: new Date(startedAt + data.durationMinutes * 60_000).toISOString(), answers: sessionAnswers(session), answerRevision: Number.isInteger(session.answerRevision) ? session.answerRevision : 0 }
}

async function save(user, { classId, assessmentId, answers, revision }, now) {
  await authorize(user, classId)
  const classRef = user.db.doc(`classes/${classId}`)
  const assessmentRef = classRef.collection('assessments').doc(assessmentId)
  const [classroom, assessment] = await Promise.all([classRef.get(), assessmentRef.get()])
  if (!classroom.exists || classroom.data().archived === true) throw failure(409, 'CLASS_NOT_AVAILABLE')
  if (!assessment.exists || assessment.data().status !== 'published') throw failure(404, 'ASSESSMENT_NOT_AVAILABLE')
  const sessionRef = assessmentRef.collection('attemptSessions').doc(user.uid)
  const attemptRef = assessmentRef.collection('attempts').doc(user.uid)
  if (!Array.isArray(assessment.data().questions) || Object.keys(answers).some(id => !assessment.data().questions.some(question => question.id === id))) throw failure(400, 'INVALID_REQUEST')
  return user.db.runTransaction(async (tx) => {
    const [session, attempt] = await Promise.all([tx.get(sessionRef), tx.get(attemptRef)])
    if (attempt.exists || !session.exists || session.data()?.status === 'submitted') throw failure(409, 'ASSESSMENT_ALREADY_SUBMITTED')
    requireOpenWindow(assessment.data(), now())
    const deadline = Date.parse(session.data().startedAt) + assessment.data().durationMinutes * 60_000
    if (!Number.isFinite(deadline)) throw failure(409, 'ASSESSMENT_CONFIGURATION_ERROR')
    if (now() >= deadline) throw failure(409, 'ASSESSMENT_CLOSED')
    const currentRevision = Number.isInteger(session.data()?.answerRevision) ? session.data().answerRevision : 0
    if (revision <= currentRevision) return { revision: currentRevision }
    tx.set(sessionRef, { answers, answerRevision: revision, lastSavedAt: new Date(now()).toISOString() }, { merge: true })
    return { revision }
  })
}

export function createStudentWorkspaceHandler({ authenticate = requireFirebaseUser, now = Date.now } = {}) {
  return async function handler(request, response) {
    response.setHeader('Cache-Control', 'no-store')
    if (request.method !== 'POST') return response.status(405).json({ error: 'METHOD_NOT_ALLOWED' })
    try {
      const user = await authenticate(request)
      if (!user) return response.status(401).json({ error: 'AUTHENTICATION_REQUIRED' })
      const input = inputOf(request.body)
      if (!input) return response.status(400).json({ error: 'INVALID_REQUEST' })
      if (input.action === 'join') return response.status(200).json(await join(user, input))
      if (input.action === 'list') {
        const items = await user.db.collection(`studentClasses/${user.uid}/classes`).get()
        const classes = (await Promise.all(items.docs.map(async (doc) => {
          const classroom = await user.db.doc(`classes/${doc.id}`).get()
          return classroom.exists && classroom.data()?.archived !== true ? { id: doc.id, name: classroom.data().name } : null
        }))).filter(Boolean)
        return response.status(200).json({ classes })
      }
      if (input.action === 'load') return response.status(200).json(await load(user, input.classId))
      if (input.action === 'save') return response.status(200).json(await save(user, input, now))
      return response.status(200).json(await open(user, input, now))
    } catch (error) {
      const safe = ['INVALID_REQUEST', 'STUDENT_ACCESS_REQUIRED', 'JOIN_CODE_NOT_FOUND', 'CLASS_NOT_AVAILABLE', 'ROLE_CONFLICT', 'ASSESSMENT_NOT_AVAILABLE', 'ASSESSMENT_CONFIGURATION_ERROR', 'ASSESSMENT_ALREADY_SUBMITTED', 'ASSESSMENT_NOT_OPEN', 'ASSESSMENT_CLOSED'].includes(error?.code)
      return response.status(safe ? error.status : 500).json({ error: safe ? error.code : 'STUDENT_WORKSPACE_UNAVAILABLE' })
    }
  }
}

export default createStudentWorkspaceHandler()
