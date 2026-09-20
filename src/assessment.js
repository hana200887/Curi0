function questionForStudent(question) {
  const { correctChoice: _correctChoice, ...studentQuestion } = question
  return Object.freeze({ ...studentQuestion, choices: Object.freeze([...question.choices]) })
}

function topicRows(questions, answers) {
  const rows = new Map()
  for (const question of questions) {
    const current = rows.get(question.topic) ?? { topic: question.topic, correct: 0, total: 0 }
    current.total += 1
    if (Object.hasOwn(answers, question.id) && ['A', 'B', 'C', 'D'].includes(answers[question.id]) && answers[question.id] === question.correctChoice) current.correct += 1
    rows.set(question.topic, current)
  }
  return [...rows.values()].map((row) => ({ ...row, percent: Math.round((row.correct / row.total) * 100) }))
}

export function publishAssessment(assessment, classId) {
  const questionSnapshot = Object.freeze(assessment.questions.map((question) => Object.freeze({ ...question, choices: Object.freeze([...question.choices]) })))
  return Object.freeze({
    id: assessment.id,
    title: assessment.title,
    durationMinutes: assessment.durationMinutes,
    classId,
    questionSnapshot,
    studentQuestions: Object.freeze(questionSnapshot.map(questionForStudent)),
  })
}

export function gradeAttempt(assessment, rawAnswers, durationSeconds) {
  const answers = rawAnswers && typeof rawAnswers === 'object' ? rawAnswers : {}
  let correct = 0
  let incorrect = 0
  let unanswered = 0
  for (const question of assessment.questions) {
    const answer = Object.hasOwn(answers, question.id) ? answers[question.id] : undefined
    if (!['A', 'B', 'C', 'D'].includes(answer)) unanswered += 1
    else if (answer === question.correctChoice) correct += 1
    else incorrect += 1
  }
  return {
    correct,
    incorrect,
    unanswered,
    scorePercent: assessment.questions.length ? Math.round((correct / assessment.questions.length) * 100) : 0,
    durationSeconds: Math.max(0, Math.round(Number(durationSeconds) || 0)),
    topicStats: topicRows(assessment.questions, answers),
  }
}

export function buildStudentDashboard({ student, attempts }) {
  const completed = [...attempts].sort((left, right) => new Date(left.submittedAt).getTime() - new Date(right.submittedAt).getTime())
  const latest = completed.at(-1)
  const previous = completed.at(-2)
  const revisionFocus = latest?.topicStats?.slice().sort((left, right) => left.percent - right.percent)[0]
  return {
    student,
    completedAssessments: completed.length,
    latestScore: latest?.scorePercent ?? null,
    scoreChange: latest && previous ? latest.scorePercent - previous.scorePercent : null,
    revisionFocus: revisionFocus ? { topic: revisionFocus.topic, percent: revisionFocus.percent } : null,
  }
}

export function buildStudentReviewDashboard({ assessment, attempt }) {
  const answers = assessment.questions.map((question, index) => {
    const selectedChoice = Object.hasOwn(attempt.answers ?? {}, question.id) ? attempt.answers[question.id] : null
    const status = !['A', 'B', 'C', 'D'].includes(selectedChoice) ? 'unanswered' : selectedChoice === question.correctChoice ? 'correct' : 'incorrect'
    return { questionId: question.id, index: index + 1, topic: question.topic, prompt: question.prompt, choices: [...question.choices], selectedChoice, correctChoice: question.correctChoice, status }
  })
  const revisionFocus = [...(attempt.topicStats ?? [])].sort((left, right) => left.percent - right.percent)[0]
  return {
    accuracy: assessment.questions.length ? Math.round((attempt.correct / assessment.questions.length) * 100) : 0,
    revisionFocus: revisionFocus && revisionFocus.percent < 100 ? { topic: revisionFocus.topic, percent: revisionFocus.percent } : null,
    answers,
  }
}

export function buildClassDashboard({ roster, assessment, attempts, progress = [] }) {
  const attemptByStudent = new Map(attempts.map((attempt) => [attempt.studentId, attempt]))
  const submittedAttempts = roster.map((student) => attemptByStudent.get(student.id)).filter(Boolean)
  const progressByStudent = new Map(progress.map((item) => [item.studentId, item.status]))
  const studentProgress = roster.map((student) => ({
    studentId: student.id,
    status: attemptByStudent.has(student.id) ? 'submitted' : progressByStudent.get(student.id) === 'in_progress' ? 'in_progress' : progressByStudent.get(student.id) === 'expired' ? 'expired' : 'not_started',
  }))
  const progressCounts = {
    submitted: studentProgress.filter((item) => item.status === 'submitted').length,
    inProgress: studentProgress.filter((item) => item.status === 'in_progress').length,
    expired: studentProgress.filter((item) => item.status === 'expired').length,
    notStarted: studentProgress.filter((item) => item.status === 'not_started').length,
  }
  const questionStats = assessment.questions.map((question, index) => {
    const correct = submittedAttempts.filter((attempt) => attempt.answers?.[question.id] === question.correctChoice).length
    return { questionId: question.id, topic: question.topic, correctRate: submittedAttempts.length ? Math.round((correct / submittedAttempts.length) * 100) : 0, index }
  })
  const hardestQuestions = submittedAttempts.length ? questionStats.sort((left, right) => left.correctRate - right.correctRate || left.index - right.index).map(({ index: _index, ...question }) => question) : []
  const averageScore = submittedAttempts.length ? Math.round(submittedAttempts.reduce((sum, attempt) => sum + attempt.scorePercent, 0) / submittedAttempts.length) : null
  const scoreBands = [
    { label: '0–49', min: 0, max: 49 },
    { label: '50–69', min: 50, max: 69 },
    { label: '70–84', min: 70, max: 84 },
    { label: '85–100', min: 85, max: 100 },
  ].map(({ label, min, max }) => ({ label, count: submittedAttempts.filter((attempt) => attempt.scorePercent >= min && attempt.scorePercent <= max).length }))
  const topics = new Map()
  for (const question of assessment.questions) {
    const current = topics.get(question.topic) ?? { topic: question.topic, correct: 0, total: 0 }
    current.correct += submittedAttempts.filter((attempt) => attempt.answers?.[question.id] === question.correctChoice).length
    current.total += submittedAttempts.length
    topics.set(question.topic, current)
  }
  const topicAccuracy = submittedAttempts.length ? [...topics.values()].map((item) => ({ ...item, percent: Math.round((item.correct / item.total) * 100) })) : []
  return {
    submitted: submittedAttempts.length,
    notSubmitted: roster.length - submittedAttempts.length,
    averageScore,
    completionRate: roster.length ? Math.round((submittedAttempts.length / roster.length) * 100) : 0,
    progressCounts,
    studentProgress,
    scoreBands,
    topicAccuracy,
    hardestQuestions,
  }
}
