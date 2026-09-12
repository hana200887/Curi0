import { buildClassDashboard } from '../src/assessment.js'
import { generateInsightDraft } from '../src/insight.js'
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
  const { classId, assessmentId } = request.body ?? {}
  if (!validId(classId) || !validId(assessmentId)) return response.status(400).json({ error: 'INVALID_REQUEST' })
  const user = await requireFirebaseUser(request)
  if (!user) return response.status(401).json({ error: 'AUTHENTICATION_REQUIRED' })
  if (!allowed(user.uid)) return response.status(429).json({ error: 'RATE_LIMITED' })
  try {
    const classRef = user.db.doc(`classes/${classId}`)
    const memberRef = classRef.collection('members').doc(user.uid)
    const assessmentRef = classRef.collection('assessments').doc(assessmentId)
    const keysRef = classRef.collection('answerKeys').doc(assessmentId)
    const member = await memberRef.get()
    if (!member.exists || member.data()?.role !== 'teacher') return response.status(403).json({ error: 'TEACHER_ACCESS_REQUIRED' })
    const [assessment, keys, members, attempts] = await Promise.all([assessmentRef.get(), keysRef.get(), classRef.collection('members').get(), assessmentRef.collection('attempts').get()])
    if (!assessment.exists || !keys.exists) return response.status(404).json({ error: 'ASSESSMENT_NOT_FOUND' })
    const assessmentData = assessment.data()
    const answerKeys = keys.data()?.answerKeys
    if (!Array.isArray(assessmentData.questions) || !answerKeys || typeof answerKeys !== 'object') return response.status(500).json({ error: 'ASSESSMENT_CONFIGURATION_ERROR' })
    const roster = members.docs.filter((document) => document.data().role === 'student').map((document) => ({ id: document.id, displayName: document.data().displayName || 'Học sinh' }))
    const questions = assessmentData.questions.map((question) => ({ ...question, correctChoice: answerKeys[question.id] }))
    const dashboard = buildClassDashboard({ roster, assessment: { questions }, attempts: attempts.docs.map((document) => document.data()) })
    const result = await generateInsightDraft({ assessmentTitle: assessmentData.title, dashboard }, { apiKey: process.env.GEMINI_API_KEY, model: process.env.GEMINI_MODEL || 'gemini-2.5-flash' })
    if (result.error) return response.status(result.error === 'AI_NOT_CONFIGURED' ? 503 : 502).json(result)
    await classRef.collection('insights').doc(assessmentId).set({ assessmentId, draft: result.draft, evidence: result.evidence ?? [], status: 'teacher_review_required', generatedAt: new Date().toISOString(), generatedBy: user.uid }, { merge: true })
    return response.status(200).json(result)
  } catch {
    return response.status(500).json({ error: 'INSIGHT_UNAVAILABLE' })
  }
}
