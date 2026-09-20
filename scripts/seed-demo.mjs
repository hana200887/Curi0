import { readFile } from 'node:fs/promises'
import { cert, getApps, initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore } from 'firebase-admin/firestore'
import { gradeAttempt } from '../src/assessment.js'

const teacherEmailIndex = process.argv.indexOf('--teacher-email')
const teacherEmail = teacherEmailIndex >= 0 ? process.argv[teacherEmailIndex + 1] : ''
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(teacherEmail)) throw Error('Dùng: node scripts/seed-demo.mjs --teacher-email teacher@example.com')

async function serviceAccount() {
  const source = await readFile(new URL('../.env.local', import.meta.url), 'utf8')
  const line = source.split(/\r?\n/).find((item) => item.startsWith('FIREBASE_SERVICE_ACCOUNT_JSON='))
  if (!line) throw Error('Thiếu FIREBASE_SERVICE_ACCOUNT_JSON trong .env.local')
  const raw = line.slice('FIREBASE_SERVICE_ACCOUNT_JSON='.length).trim().replace(/^['"]|['"]$/g, '')
  return JSON.parse(raw)
}

const app = getApps()[0] ?? initializeApp({ credential: cert(await serviceAccount()) })
const auth = getAuth(app)
const db = getFirestore(app)
const teacher = await auth.getUserByEmail(teacherEmail)
const classId = 'demo-6a-toan-2026'
const assessmentId = 'demo-kiem-tra-chuong-2'
const now = new Date()
const nowIso = now.toISOString()
const classRef = db.doc(`classes/${classId}`)
const existing = await classRef.get()
if (existing.exists && existing.data()?.demoOwnerId !== teacher.uid) throw Error('Lớp demo hiện có thuộc tài khoản khác; không ghi đè.')

const students = [
  'Nguyễn Minh Anh', 'Trần Gia Bảo', 'Lê Phương Chi', 'Vũ Đức Duy', 'Hoàng Mai Anh', 'Phạm Quang Huy',
  'Đỗ Khánh Linh', 'Bùi Anh Minh', 'Ngô Thảo My', 'Trịnh Mạnh Quân', 'Lý Thu Hà', 'Đặng Quốc Nam',
  'Phan Bảo Ngọc', 'Nguyễn Đức Phúc', 'Trần Hải Yến', 'Võ Gia Hân', 'Lê Tuấn Kiệt', 'Nguyễn Bảo Trâm',
  'Đinh Minh Khoa', 'Phạm Ngọc Lan', 'Huỳnh Thanh Tâm', 'Lê Bảo Vy', 'Trần Nhật Minh', 'Ngô Phương Thảo',
]

const questions = [
  ['Số tự nhiên', 'Số nào chia hết cho 3?', ['124', '135', '142', '154'], 'B'],
  ['Số tự nhiên', 'Kết quả của 125 × 8 là?', ['900', '1 000', '1 080', '1 200'], 'B'],
  ['Phân số', 'Phân số nào bằng 3/4?', ['6/8', '4/6', '3/8', '7/8'], 'A'],
  ['Phân số', 'Tổng 2/5 + 1/5 bằng?', ['3/10', '3/5', '2/10', '1/5'], 'B'],
  ['Số thập phân', '3,75 + 1,25 bằng?', ['4,00', '4,50', '5,00', '5,50'], 'C'],
  ['Số thập phân', '2,4 × 0,5 bằng?', ['0,12', '1,2', '1,9', '12'], 'B'],
  ['Tỉ số – Tỉ lệ', 'Tỉ số 12 : 18 rút gọn là?', ['2 : 3', '3 : 2', '6 : 9', '4 : 6'], 'A'],
  ['Tỉ số – Tỉ lệ', 'Nếu 3 quyển vở giá 18 000đ, 5 quyển giá?', ['24 000đ', '27 000đ', '30 000đ', '36 000đ'], 'C'],
  ['Hình học cơ bản', 'Chu vi hình vuông cạnh 6 cm là?', ['12 cm', '18 cm', '24 cm', '36 cm'], 'C'],
  ['Hình học cơ bản', 'Diện tích hình chữ nhật 8 cm × 5 cm là?', ['13 cm²', '20 cm²', '40 cm²', '80 cm²'], 'C'],
].map(([topic, prompt, choices, correctChoice], index) => ({ id: `q${index + 1}`, topic, prompt, choices, correctChoice }))

const publicQuestions = questions.map(({ correctChoice: _correctChoice, ...question }) => question)
const scoreCounts = [10, 10, 9, 9, 9, 9, 8, 8, 8, 8, 8, 8, 7, 7, 7, 7, 7, 6, 6, 5]
const coreIds = questions.slice(0, 8).map((question) => question.id)
const nextChoice = (choice) => 'ABCD'[('ABCD'.indexOf(choice) + 1) % 4]

function answersFor(studentIndex, count) {
  const rotatedCore = coreIds.map((_, index) => coreIds[(index + studentIndex) % coreIds.length])
  const ordered = studentIndex < 9 ? ['q9', 'q10', ...rotatedCore] : [...rotatedCore, 'q9', 'q10']
  const correctIds = new Set(ordered.slice(0, count))
  return Object.fromEntries(questions.map((question) => [question.id, correctIds.has(question.id) ? question.correctChoice : nextChoice(question.correctChoice)]))
}

const batch = db.batch()
batch.set(classRef, {
  name: 'DEMO · Lớp 6A – Toán', teacherId: teacher.uid, ownerId: teacher.uid, demoOwnerId: teacher.uid,
  joinCode: 'CURIO-DEMO6A', archived: false, createdAt: nowIso, demo: true,
}, { merge: true })
batch.set(classRef.collection('members').doc(teacher.uid), { role: 'teacher', displayName: teacher.displayName || 'Giáo viên demo', joinedAt: nowIso }, { merge: true })
batch.set(db.doc('joinCodes/CURIO-DEMO6A'), { classId, role: 'student', createdBy: teacher.uid, createdAt: nowIso, demo: true }, { merge: true })

for (const [index, displayName] of students.entries()) {
  const studentId = `demo-student-${String(index + 1).padStart(2, '0')}`
  batch.set(classRef.collection('members').doc(studentId), { role: 'student', displayName, joinedAt: nowIso, demo: true }, { merge: true })
}

const draft = { id: assessmentId, title: 'Kiểm tra Chương 2', durationMinutes: 30, status: 'published', questions, assignment: { opensAt: null, closesAt: null } }
batch.set(classRef.collection('assessmentDrafts').doc(assessmentId), draft, { merge: true })
batch.set(classRef.collection('assessments').doc(assessmentId), {
  id: assessmentId, title: draft.title, durationMinutes: draft.durationMinutes, status: 'published', questions: publicQuestions,
  assignment: draft.assignment, publishedAt: nowIso, publishedBy: teacher.uid, demo: true,
}, { merge: true })
batch.set(classRef.collection('answerKeys').doc(assessmentId), { assessmentId, answerKeys: Object.fromEntries(questions.map((question) => [question.id, question.correctChoice])), createdAt: nowIso, demo: true }, { merge: true })

for (const [index, count] of scoreCounts.entries()) {
  const studentId = `demo-student-${String(index + 1).padStart(2, '0')}`
  const answers = answersFor(index, count)
  const grade = gradeAttempt({ questions }, answers, 1_000 + index * 73)
  batch.set(classRef.collection('assessments').doc(assessmentId).collection('attempts').doc(studentId), {
    ...grade, answers, studentId, submittedAt: new Date(now.getTime() - (index + 10) * 60_000).toISOString(), demo: true,
  }, { merge: true })
}

for (const [studentIndex, startedMinutesAgo] of [[20, 12], [21, 130], [22, 170]]) {
  const studentId = `demo-student-${String(studentIndex + 1).padStart(2, '0')}`
  batch.set(classRef.collection('assessments').doc(assessmentId).collection('attemptSessions').doc(studentId), {
    startedAt: new Date(now.getTime() - startedMinutesAgo * 60_000).toISOString(), startedBy: studentId, answers: {}, answerRevision: 0, demo: true,
  }, { merge: true })
}

batch.set(classRef.collection('insights').doc(assessmentId), {
  assessmentId,
  draft: 'Kết quả cho thấy đa số học sinh nắm chắc số tự nhiên, phân số và số thập phân. Chủ đề hình học cơ bản có độ chính xác thấp hơn; nên giao thêm bài luyện về chu vi và diện tích.',
  approvedDraft: 'Học sinh cần ôn thêm chủ đề Hình học cơ bản, đặc biệt là chu vi và diện tích. Giáo viên có thể giao bài luyện ngắn trước tiết học sau.',
  evidence: ['20/24 học sinh đã nộp bài.', 'Hình học cơ bản là chủ đề cần ưu tiên ôn tập.'],
  status: 'approved', generatedAt: nowIso, generatedBy: teacher.uid, demo: true,
}, { merge: true })

await batch.commit()
console.log(JSON.stringify({ classId, assessmentId, students: students.length, submitted: scoreCounts.length, inProgress: 1, expired: 2, notStarted: 1 }))
