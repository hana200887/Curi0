const idPattern = /^[A-Za-z0-9_-]{1,80}$/

function plainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value) && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null)
}

function cleanText(value, minimum, maximum) {
  const text = typeof value === 'string' ? value.trim() : ''
  return text.length >= minimum && text.length <= maximum ? text : null
}

export function validateAssessmentDraft(input) {
  if (!plainObject(input)) return null
  const title = cleanText(input.title, 8, 120)
  if (!title || !Number.isInteger(input.durationMinutes) || input.durationMinutes < 5 || input.durationMinutes > 180 || !Array.isArray(input.questions) || input.questions.length < 1 || input.questions.length > 50) return null
  const answerKeys = {}
  const studentQuestions = []
  for (const question of input.questions) {
    if (!plainObject(question) || typeof question.id !== 'string' || !idPattern.test(question.id) || question.id === 'prototype' || Object.hasOwn(Object.prototype, question.id) || Object.hasOwn(answerKeys, question.id)) return null
    const topic = cleanText(question.topic, 2, 80)
    const prompt = cleanText(question.prompt, 5, 700)
    if (!topic || !prompt || !Array.isArray(question.choices) || question.choices.length !== 4 || Array.from(question.choices).some((choice) => !cleanText(choice, 1, 180)) || !['A', 'B', 'C', 'D'].includes(question.correctChoice)) return null
    answerKeys[question.id] = question.correctChoice
    studentQuestions.push({ id: question.id, topic, prompt, choices: question.choices.map((choice) => choice.trim()) })
  }
  return { title, durationMinutes: input.durationMinutes, studentQuestions, answerKeys }
}
