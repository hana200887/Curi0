import { requireFirebaseUser } from './firebase-admin.js'

const idPattern = /^[A-Za-z0-9_-]{3,80}$/
const validId = (value) => typeof value === 'string' && idPattern.test(value)

export const config = { api: { bodyParser: { sizeLimit: '4kb' } } }

export default async function handler(request, response) {
  if (request.method !== 'POST') return response.status(405).json({ error: 'METHOD_NOT_ALLOWED' })
  const { classId, assessmentId, studentId, draft } = request.body ?? {}
  if (!validId(classId) || !validId(assessmentId) || !validId(studentId) || typeof draft !== 'string' || draft.trim().length < 20 || draft.length > 1_100) return response.status(400).json({ error: 'INVALID_REQUEST' })
  const user = await requireFirebaseUser(request)
  if (!user) return response.status(401).json({ error: 'AUTHENTICATION_REQUIRED' })
  try {
    const classRef = user.db.doc(`classes/${classId}`)
    const teacher = await classRef.collection('members').doc(user.uid).get()
    if (!teacher.exists || teacher.data()?.role !== 'teacher') return response.status(403).json({ error: 'TEACHER_ACCESS_REQUIRED' })
    const insightRef = classRef.collection('studentInsights').doc(studentId).collection('assessments').doc(assessmentId)
    if (!(await insightRef.get()).exists) return response.status(404).json({ error: 'INSIGHT_NOT_FOUND' })
    await insightRef.set({ approvedDraft: draft.trim(), status: 'approved', approvedAt: new Date().toISOString(), approvedBy: user.uid }, { merge: true })
    return response.status(200).json({ status: 'approved' })
  } catch {
    return response.status(500).json({ error: 'STUDENT_INSIGHT_APPROVAL_UNAVAILABLE' })
  }
}
