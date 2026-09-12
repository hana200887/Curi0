import assert from 'node:assert/strict'
import test from 'node:test'
import { validateGradeRequest } from '../src/grade-request.js'

test('grade request accepts only bounded identifiers, choices, and a duration', () => {
  const result = validateGradeRequest({ classId: 'class-11a1', assessmentId: 'physics-01', answers: { q1: 'A', q2: 'D' }, durationSeconds: 1820 })

  assert.deepEqual(result, { classId: 'class-11a1', assessmentId: 'physics-01', answers: { q1: 'A', q2: 'D' }, durationSeconds: 1820 })
})

test('grade request rejects answer keys, oversized submissions, and invalid choices', () => {
  assert.equal(validateGradeRequest({ classId: 'class-11a1', assessmentId: 'physics-01', answers: { q1: 'E' }, durationSeconds: 1 }), null)
  assert.equal(validateGradeRequest({ classId: 'class-11a1', assessmentId: 'physics-01', answers: { q1: 'A' }, answerKey: { q1: 'A' }, durationSeconds: 1 }), null)
  assert.equal(validateGradeRequest({ classId: 'class-11a1', assessmentId: 'physics-01', answers: Object.fromEntries(Array.from({ length: 51 }, (_, index) => [`q${index}`, 'A'])), durationSeconds: 1 }), null)
})
