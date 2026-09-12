import assert from 'node:assert/strict'
import test from 'node:test'
import { buildInsightInput, generateInsightDraft } from '../src/insight.js'

const dashboard = {
  submitted: 28,
  notSubmitted: 4,
  averageScore: 67,
  hardestQuestions: [{ questionId: 'q12', topic: 'Lực kéo về', correctRate: 29 }],
}

test('AI insight input contains computed statistics, never student answers or answer keys', () => {
  const input = buildInsightInput({ assessmentTitle: 'Kiểm tra 45 phút', dashboard })

  assert.deepEqual(input, {
    assessmentTitle: 'Kiểm tra 45 phút',
    submitted: 28,
    notSubmitted: 4,
    averageScore: 67,
    hardestTopics: [{ questionId: 'q12', topic: 'Lực kéo về', correctRate: 29 }],
  })
})

test('AI draft stays a teacher-review draft and handles unavailable Gemini safely', async () => {
  const result = await generateInsightDraft({ assessmentTitle: 'Kiểm tra 45 phút', dashboard }, { apiKey: '' })

  assert.deepEqual(result, { error: 'AI_NOT_CONFIGURED' })
})

test('AI draft normalizes a valid Gemini response and never bypasses review', async () => {
  const result = await generateInsightDraft({ assessmentTitle: 'Kiểm tra 45 phút', dashboard }, {
    apiKey: 'test-key',
    fetchImpl: async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '  Cần ôn lại lực kéo về.  ' }] } }] }), { status: 200 }),
  })

  assert.deepEqual(result, { draft: 'Cần ôn lại lực kéo về.', status: 'teacher_review_required', evidence: ['Câu q12 · Lực kéo về: 29% đúng.'] })
})

test('AI draft rejects invalid statistics and unavailable model responses', async () => {
  const invalid = await generateInsightDraft({ assessmentTitle: '', dashboard }, { apiKey: 'test-key' })
  const unavailable = await generateInsightDraft({ assessmentTitle: 'Kiểm tra 45 phút', dashboard }, { apiKey: 'test-key', fetchImpl: async () => new Response('busy', { status: 429 }) })

  assert.deepEqual(invalid, { error: 'INVALID_INSIGHT_INPUT' })
  assert.deepEqual(unavailable, { error: 'AI_UNAVAILABLE' })
})
