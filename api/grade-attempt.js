import { gradeAttempt } from '../src/assessment.js'
import { validateGradeRequest } from '../src/grade-request.js'
import { requireFirebaseUser } from './firebase-admin.js'

function publicResult(result) {
  const { answers: _answers, ...safe } = result
  return safe
}

export const config = { api: { bodyParser: { sizeLimit: '16kb' } } }

export function createGradeAttemptHandler({ authenticate = requireFirebaseUser, now = Date.now } = {}) {
  const requests = new Map()
  function allowed(id) {
    const time = now()
    const active = (requests.get(id) ?? []).filter((entry) => time - entry < 60_000)
    if (active.length >= 20) return false
    active.push(time)
    requests.set(id, active)
    return true
  }
  return async function handler(request, response) {
  if (request.method !== 'POST') return response.status(405).json({ error: 'METHOD_NOT_ALLOWED' })
  const input = validateGradeRequest(request.body)
  if (!input) return response.status(400).json({ error: 'INVALID_ATTEMPT' })
  const user = await authenticate(request)
  if (!user) return response.status(401).json({ error: 'AUTHENTICATION_REQUIRED' })
  if (!allowed(user.uid)) return response.status(429).json({ error: 'RATE_LIMITED' })
  try {
    const memberRef = user.db.doc(`classes/${input.classId}/members/${user.uid}`)
    const assessmentRef = user.db.doc(`classes/${input.classId}/assessments/${input.assessmentId}`)
    const keyRef = user.db.doc(`classes/${input.classId}/answerKeys/${input.assessmentId}`)
    const sessionRef = assessmentRef.collection('attemptSessions').doc(user.uid)
    const [member, assessment, keys, session] = await user.db.getAll(memberRef, assessmentRef, keyRef, sessionRef)
    if (!member.exists || member.data()?.role !== 'student') return response.status(403).json({ error: 'NOT_A_STUDENT_IN_CLASS' })
    if (!assessment.exists || !keys.exists || assessment.data()?.status !== 'published') return response.status(404).json({ error: 'ASSESSMENT_NOT_AVAILABLE' })
    const classroom = await user.db.doc(`classes/${input.classId}`).get()
    if (!classroom.exists || classroom.data()?.archived === true) return response.status(409).json({ error: 'CLASS_NOT_AVAILABLE' })
    if (!session.exists) return response.status(409).json({ error: 'ASSESSMENT_NOT_STARTED' })
    const assessmentData = assessment.data()
    const answerKeys = keys.data()?.answerKeys
    if (!Array.isArray(assessmentData.questions) || !answerKeys || typeof answerKeys !== 'object') return response.status(500).json({ error: 'ASSESSMENT_CONFIGURATION_ERROR' })
    const questions = assessmentData.questions.map((question) => ({ ...question, correctChoice: answerKeys[question.id] }))
    if (questions.length === 0 || questions.length > 50 || questions.some((question) => !['A', 'B', 'C', 'D'].includes(question.correctChoice))) return response.status(500).json({ error: 'ASSESSMENT_CONFIGURATION_ERROR' })
    const durationLimit = Number(assessmentData.durationMinutes) * 60
    const startedAt = Date.parse(session.data()?.startedAt)
    const closesAt = assessmentData.assignment?.closesAt ? Date.parse(assessmentData.assignment.closesAt) : NaN
    const elapsedSeconds = Math.max(0, Math.round((now() - startedAt) / 1000))
    if (!Number.isFinite(durationLimit) || !Number.isFinite(startedAt)) return response.status(500).json({ error: 'ASSESSMENT_CONFIGURATION_ERROR' })
    if (Number.isFinite(closesAt) && now() > closesAt) return response.status(409).json({ error: 'ASSESSMENT_CLOSED' })
    if (elapsedSeconds > durationLimit + 120) return response.status(409).json({ error: 'ASSESSMENT_TIME_EXPIRED' })
    const attemptRef = user.db.doc(`classes/${input.classId}/assessments/${input.assessmentId}/attempts/${user.uid}`)
    const result = await user.db.runTransaction(async (transaction) => {
      const [previous, activeSession] = await Promise.all([transaction.get(attemptRef), transaction.get(sessionRef)])
      if (previous.exists) return { ...previous.data(), alreadySubmitted: true }
      if (!activeSession.exists) throw new Error('SESSION_MISSING')
      const savedAnswers = activeSession.data()?.answers && typeof activeSession.data().answers === 'object' && !Array.isArray(activeSession.data().answers) ? activeSession.data().answers : input.answers
      const grade = gradeAttempt({ questions }, savedAnswers, Math.min(elapsedSeconds, durationLimit))
      const submittedAt = new Date(now()).toISOString()
      const stored = { ...grade, answers: savedAnswers, studentId: user.uid, submittedAt }
      transaction.set(attemptRef, stored)
      transaction.set(sessionRef, { status: 'submitted', submittedAt }, { merge: true })
      return stored
    })
    return response.status(200).json({ result: publicResult(result) })
  } catch {
    return response.status(500).json({ error: 'GRADE_UNAVAILABLE' })
  }
}
}

export default createGradeAttemptHandler()
