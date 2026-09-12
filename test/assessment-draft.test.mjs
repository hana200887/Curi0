import assert from 'node:assert/strict'
import test from 'node:test'
import { validateAssessmentDraft } from '../src/assessment-draft.js'

const validDraft = {
  title: 'Kiểm tra Dao động điều hòa',
  durationMinutes: 45,
  questions: [
    { id: 'q1', topic: 'Lực kéo về', prompt: 'Lực kéo về có chiều nào?', choices: ['A', 'B', 'C', 'D'], correctChoice: 'A' },
    { id: 'q2', topic: 'Năng lượng', prompt: 'Cơ năng thay đổi thế nào?', choices: ['A', 'B', 'C', 'D'], correctChoice: 'C' },
  ],
}

test('teacher assessment draft keeps the answer key separate from student questions', () => {
  const draft = validateAssessmentDraft(validDraft)

  assert.deepEqual(draft.studentQuestions[0], { id: 'q1', topic: 'Lực kéo về', prompt: 'Lực kéo về có chiều nào?', choices: ['A', 'B', 'C', 'D'] })
  assert.deepEqual(draft.answerKeys, { q1: 'A', q2: 'C' })
})

test('teacher assessment draft rejects duplicate ids, missing keys, and more than 50 questions', () => {
  assert.equal(validateAssessmentDraft({ ...validDraft, questions: [validDraft.questions[0], validDraft.questions[0]] }), null)
  assert.equal(validateAssessmentDraft({ ...validDraft, questions: [{ ...validDraft.questions[0], correctChoice: 'Z' }] }), null)
  assert.equal(validateAssessmentDraft({ ...validDraft, questions: Array.from({ length: 51 }, (_, index) => ({ ...validDraft.questions[0], id: `q${index}` })) }), null)
})
