import assert from 'node:assert/strict'
import test from 'node:test'
import { buildStudentInsightInput, generateStudentInsightDraft } from '../src/student-insight.js'

const source = {
  assessmentTitle: 'Kiểm tra Dao động điều hòa',
  attempt: {
    scorePercent: 62,
    durationSeconds: 2430,
    topicStats: [{ topic: 'Lực kéo về', correct: 2, total: 6, percent: 33 }, { topic: 'Năng lượng', correct: 6, total: 8, percent: 75 }],
  },
  errors: [{ questionId: 'q18', topic: 'Lực kéo về', prompt: 'Lực kéo về hướng về đâu?', selectedChoice: 'B', correctChoice: 'A' }],
}

test('student AI input keeps only assessment evidence and never includes identity data', () => {
  const input = buildStudentInsightInput({ ...source, studentName: 'Nguyễn Minh' })

  assert.deepEqual(input, {
    assessmentTitle: 'Kiểm tra Dao động điều hòa',
    scorePercent: 62,
    durationMinutes: 41,
    topicStats: source.attempt.topicStats,
    errorEvidence: source.errors,
  })
  assert.equal('studentName' in input, false)
})

test('student AI draft remains teacher-review-only and safely handles a missing key', async () => {
  const result = await generateStudentInsightDraft(source, { apiKey: '' })

  assert.deepEqual(result, { error: 'AI_NOT_CONFIGURED' })
})

test('student AI draft normalizes a model response and rejects malformed inputs', async () => {
  const success = await generateStudentInsightDraft(source, {
    apiKey: 'test-key',
    fetchImpl: async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '  Ưu tiên ôn lại lực kéo về. ' }] } }] }), { status: 200 }),
  })
  const invalid = await generateStudentInsightDraft({ ...source, attempt: { ...source.attempt, topicStats: [] } }, { apiKey: 'test-key' })

  assert.deepEqual(success, { draft: 'Ưu tiên ôn lại lực kéo về.', status: 'teacher_review_required', evidence: ['Chủ đề Lực kéo về: 2/6 (33%).', 'Câu q18: chọn B, đáp án A.'] })
  assert.deepEqual(invalid, { error: 'INVALID_STUDENT_INSIGHT_INPUT' })
})
