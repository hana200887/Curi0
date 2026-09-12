const idPattern = /^[A-Za-z0-9_-]{3,80}$/
const questionIdPattern = /^[A-Za-z0-9_-]{1,80}$/
const validId = (value) => typeof value === 'string' && idPattern.test(value)

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value) && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null)
}

export function validateGradeRequest(input) {
  if (!isPlainObject(input)) return null
  if (Object.keys(input).some((key) => !['classId', 'assessmentId', 'answers', 'durationSeconds'].includes(key))) return null
  if (!validId(input.classId) || !validId(input.assessmentId) || !isPlainObject(input.answers) || !Number.isInteger(input.durationSeconds) || input.durationSeconds < 0 || input.durationSeconds > 86_400) return null
  const entries = Object.entries(input.answers)
  if (entries.length > 50 || entries.some(([questionId, answer]) => !questionIdPattern.test(questionId) || !['A', 'B', 'C', 'D'].includes(answer))) return null
  return { classId: input.classId, assessmentId: input.assessmentId, answers: { ...input.answers }, durationSeconds: input.durationSeconds }
}
