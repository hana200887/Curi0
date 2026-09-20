import assert from 'node:assert/strict'
import test from 'node:test'
import { buildClassDashboard, buildStudentDashboard, buildStudentReviewDashboard, gradeAttempt, publishAssessment } from '../src/assessment.js'

const assessment = {
  id: 'physics-50',
  title: 'Kiểm tra Dao động điều hòa',
  durationMinutes: 45,
  questions: [
    { id: 'q1', topic: 'Lực kéo về', choices: ['A', 'B', 'C', 'D'], correctChoice: 'A' },
    { id: 'q2', topic: 'Lực kéo về', choices: ['A', 'B', 'C', 'D'], correctChoice: 'C' },
    { id: 'q3', topic: 'Năng lượng', choices: ['A', 'B', 'C', 'D'], correctChoice: 'B' },
  ],
}

test('publishing freezes the assessment version and keeps answers server-only', () => {
  const published = publishAssessment(assessment, 'class-11a1')

  assert.equal(published.classId, 'class-11a1')
  assert.equal(published.questionSnapshot[0].correctChoice, 'A')
  assert.equal(published.studentQuestions[0].correctChoice, undefined)
  assert.equal(Object.isFrozen(published.questionSnapshot), true)
})

test('grading returns a deterministic score and topic breakdown', () => {
  const result = gradeAttempt(assessment, { q1: 'A', q2: 'D', q3: 'B' }, 1_800)

  assert.deepEqual(result, {
    correct: 2,
    incorrect: 1,
    unanswered: 0,
    scorePercent: 67,
    durationSeconds: 1800,
    topicStats: [
      { topic: 'Lực kéo về', correct: 1, total: 2, percent: 50 },
      { topic: 'Năng lượng', correct: 1, total: 1, percent: 100 },
    ],
  })
})

test('student dashboard compares only completed results and identifies a revision focus', () => {
  const dashboard = buildStudentDashboard({
    student: { id: 'student-1', displayName: 'Minh' },
    attempts: [
      { assessmentId: 'old', submittedAt: 1, scorePercent: 40, topicStats: [{ topic: 'Lực kéo về', correct: 1, total: 3, percent: 33 }] },
      { assessmentId: 'physics-50', submittedAt: 2, scorePercent: 67, topicStats: [{ topic: 'Lực kéo về', correct: 1, total: 2, percent: 50 }, { topic: 'Năng lượng', correct: 1, total: 1, percent: 100 }] },
    ],
  })

  assert.equal(dashboard.latestScore, 67)
  assert.equal(dashboard.scoreChange, 27)
  assert.deepEqual(dashboard.revisionFocus, { topic: 'Lực kéo về', percent: 50 })
})

test('class dashboard separates not-submitted students from zero scores and surfaces difficult questions', () => {
  const dashboard = buildClassDashboard({
    roster: [{ id: 's1', displayName: 'Minh' }, { id: 's2', displayName: 'Lan' }, { id: 's3', displayName: 'An' }],
    assessment,
    attempts: [
      { studentId: 's1', answers: { q1: 'A', q2: 'D', q3: 'B' }, scorePercent: 67 },
      { studentId: 's2', answers: { q1: 'B', q2: 'D', q3: 'B' }, scorePercent: 33 },
    ],
  })

  assert.equal(dashboard.submitted, 2)
  assert.equal(dashboard.notSubmitted, 1)
  assert.equal(dashboard.averageScore, 50)
  assert.deepEqual(dashboard.hardestQuestions[0], { questionId: 'q2', topic: 'Lực kéo về', correctRate: 0 })
})

test('class dashboard separates every student progress state and summarizes score and topic analysis', () => {
  const dashboard = buildClassDashboard({
    roster: [
      { id: 'submitted', displayName: 'Đã nộp' },
      { id: 'active', displayName: 'Đang làm' },
      { id: 'expired', displayName: 'Hết lượt' },
      { id: 'waiting', displayName: 'Chưa bắt đầu' },
    ],
    assessment,
    attempts: [{ studentId: 'submitted', answers: { q1: 'A', q2: 'D', q3: 'B' }, scorePercent: 67 }],
    progress: [{ studentId: 'active', status: 'in_progress' }, { studentId: 'expired', status: 'expired' }],
  })

  assert.equal(dashboard.completionRate, 25)
  assert.deepEqual(dashboard.progressCounts, { submitted: 1, inProgress: 1, expired: 1, notStarted: 1 })
  assert.deepEqual(dashboard.studentProgress.map(item => [item.studentId, item.status]), [
    ['submitted', 'submitted'], ['active', 'in_progress'], ['expired', 'expired'], ['waiting', 'not_started'],
  ])
  assert.deepEqual(dashboard.scoreBands.map(item => item.count), [0, 1, 0, 0])
  assert.deepEqual(dashboard.topicAccuracy, [
    { topic: 'Lực kéo về', correct: 1, total: 2, percent: 50 },
    { topic: 'Năng lượng', correct: 1, total: 1, percent: 100 },
  ])
})

test('grading counts invalid choices as unanswered and dashboards remain useful before submissions', () => {
  const result = gradeAttempt(assessment, { q1: 'Z' }, -4)
  const dashboard = buildClassDashboard({ roster: [{ id: 's1', displayName: 'Minh' }], assessment, attempts: [] })

  assert.equal(result.unanswered, 3)
  assert.equal(result.durationSeconds, 0)
  assert.equal(dashboard.averageScore, null)
  assert.deepEqual(dashboard.hardestQuestions, [])
})

test('student dashboard is empty before a completed assessment exists', () => {
  const dashboard = buildStudentDashboard({ student: { id: 'student-1', displayName: 'Minh' }, attempts: [] })

  assert.deepEqual(dashboard, { student: { id: 'student-1', displayName: 'Minh' }, completedAssessments: 0, latestScore: null, scoreChange: null, revisionFocus: null })
})

test('grading accepts A-D labels with real option text and rejects option text as answers', () => {
  const real = { ...assessment, questions: assessment.questions.map(q => ({ ...q, choices: ['Một', 'Hai', 'Ba', 'Bốn'] })) }
  const grade = gradeAttempt(real, { q1: 'A', q2: 'D', q3: 'Hai' }, 20)
  assert.deepEqual([grade.correct, grade.incorrect, grade.unanswered], [1, 1, 1])
  assert.equal(grade.topicStats[0].percent, 50)
})

test('student dashboard orders unsorted ISO timestamps chronologically including offsets', () => {
  const attempts = [
    { submittedAt: '2026-09-08T10:00:00Z', scorePercent: 90 },
    { submittedAt: '2026-09-08T15:00:00+07:00', scorePercent: 40 },
    { submittedAt: '2026-09-08T09:00:00Z', scorePercent: 60 },
  ]
  const original = structuredClone(attempts)
  const result = buildStudentDashboard({ student: {}, attempts })
  assert.equal(result.latestScore, 90)
  assert.equal(result.scoreChange, 30)
  assert.deepEqual(attempts, original)
})

test('grading ignores inherited answers in both score and topic statistics', () => {
  const result = gradeAttempt(assessment, Object.create({ q1: 'A', q2: 'C', q3: 'B' }), 0)
  assert.equal(result.correct, 0)
  assert.equal(result.unanswered, 3)
  assert.ok(result.topicStats.every(row => row.correct === 0))
})

test('student review dashboard separates wrong and unanswered answers without changing the submitted attempt', () => {
  const attempt = { studentId: 's1', answers: { q1: 'A', q2: 'D' }, scorePercent: 33, correct: 1, incorrect: 1, unanswered: 1, durationSeconds: 900, topicStats: [{ topic: 'Lực kéo về', correct: 1, total: 2, percent: 50 }, { topic: 'Năng lượng', correct: 0, total: 1, percent: 0 }] }
  const original = structuredClone(attempt)

  const dashboard = buildStudentReviewDashboard({ assessment, attempt })

  assert.equal(dashboard.accuracy, 33)
  assert.deepEqual(dashboard.revisionFocus, { topic: 'Năng lượng', percent: 0 })
  assert.deepEqual(dashboard.answers.map((item) => [item.questionId, item.status]), [['q1', 'correct'], ['q2', 'incorrect'], ['q3', 'unanswered']])
  assert.deepEqual(attempt, original)
})

test('student review omits a revision focus when every topic is mastered', () => {
  const attempt = { studentId: 's1', answers: { q1: 'A', q2: 'C', q3: 'B' }, scorePercent: 100, correct: 3, incorrect: 0, unanswered: 0, durationSeconds: 900, topicStats: [{ topic: 'Lực kéo về', correct: 2, total: 2, percent: 100 }, { topic: 'Năng lượng', correct: 1, total: 1, percent: 100 }] }

  assert.equal(buildStudentReviewDashboard({ assessment, attempt }).revisionFocus, null)
})
