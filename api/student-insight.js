import { generateStudentInsightDraft } from '../src/student-insight.js'
import { requireFirebaseUser } from './firebase-admin.js'

const idPattern = /^[A-Za-z0-9_-]{3,80}$/
const validId = (value) => typeof value === 'string' && idPattern.test(value)
const requests = new Map()

function allowed(id) {
  const now = Date.now()
  const active = (requests.get(id) ?? []).filter((time) => now - time < 60_000)
  if (active.length >= 8) return false
  active.push(now)
  requests.set(id, active)
  return true
}

export const config = { api: { bodyParser: { sizeLimit: '4kb' } } }

export default async function handler(request, response) {
  if (request.method !== 'POST') return response.status(405).json({ error: 'METHOD_NOT_ALLOWED' })
  const { classId, assessmentId, studentId } = request.body ?? {}
  if (!validId(classId) || !validId(assessmentId) || !validId(studentId)) return response.status(400).json({ error: 'INVALID_REQUEST' })
  const user = await requireFirebaseUser(request)
  if (!user) return response.status(401).json({ error: 'AUTHENTICATION_REQUIRED' })
  if (!allowed(user.uid)) return response.status(429).json({ error: 'RATE_LIMITED' })
  try {
    const classRef = user.db.doc(`classes/${classId}`)
    const assessmentRef = classRef.collection('assessments').doc(assessmentId)
    const teacher = await classRef.collection('members').doc(user.uid).get()
    if (!teacher.exists || teacher.data()?.role !== 'teacher') return response.status(403).json({ error: 'TEACHER_ACCESS_REQUIRED' })
    const [student, assessment, keys, attempt] = await Promise.all([
      classRef.collection('members').doc(studentId).get(),
      assessmentRef.get(),
      classRef.collection('answerKeys').doc(assessmentId).get(),
      assessmentRef.collection('attempts').doc(studentId).get(),
    ])
    if (!student.exists || student.data()?.role !== 'student' || !assessment.exists || !keys.exists || !attempt.exists) return response.status(404).json({ error: 'STUDENT_RESULT_NOT_FOUND' })
    const questions = assessment.data()?.questions
    const answerKeys = keys.data()?.answerKeys
    const attemptData = attempt.data()
    if (!Array.isArray(questions) || !answerKeys || typeof answerKeys !== 'object' || !Array.isArray(attemptData.topicStats) || !attemptData.answers || typeof attemptData.answers !== 'object') return response.status(500).json({ error: 'ASSESSMENT_CONFIGURATION_ERROR' })
    const errorEvidence = questions.filter((question) => attemptData.answers[question.id] && attemptData.answers[question.id] !== answerKeys[question.id]).slice(0, 8).map((question) => ({ questionId: question.id, topic: question.topic, prompt: question.prompt, selectedChoice: attemptData.answers[question.id], correctChoice: answerKeys[question.id] }))
    const result = await generateStudentInsightDraft({ assessmentTitle: assessment.data().title, attempt: attemptData, errors: errorEvidence }, { apiKey: process.env.GEMINI_API_KEY, model: process.env.GEMINI_MODEL || 'gemini-2.5-flash' })
    if (result.error) return response.status(result.error === 'AI_NOT_CONFIGURED' ? 503 : 502).json(result)
    await classRef.collection('studentInsights').doc(studentId).collection('assessments').doc(assessmentId).set({ assessmentId, studentId, draft: result.draft, evidence: result.evidence ?? [], status: 'teacher_review_required', generatedAt: new Date().toISOString(), generatedBy: user.uid }, { merge: true })
    return response.status(200).json(result)
  } catch {
    return response.status(500).json({ error: 'STUDENT_INSIGHT_UNAVAILABLE' })
  }
}
