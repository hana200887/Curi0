import assert from 'node:assert/strict'
import test from 'node:test'
import createClass from '../api/create-class.js'
import joinClass from '../api/join-class.js'
import publishAssessment from '../api/publish-assessment.js'
import gradeAttempt from '../api/grade-attempt.js'
import createInsight from '../api/ai-insight.js'
import createStudentInsight from '../api/student-insight.js'
import approveInsight from '../api/approve-insight.js'
import approveStudentInsight from '../api/approve-student-insight.js'

function response() {
  return { statusCode: 200, status(code) { this.statusCode = code; return this }, json(body) { this.body = body; return this }, setHeader() {} }
}
async function call(handler, body, method = 'POST') {
  const result = response()
  await handler({ method, body, headers: {} }, result)
  return result
}
test('active APIs reject malformed input before Firebase access', async () => {
  for (const [name, handler] of Object.entries({ gradeAttempt, createInsight, createStudentInsight, approveInsight, approveStudentInsight })) {
    assert.equal((await call(handler, {})).statusCode, 400, name)
    assert.equal((await call(handler, {}, 'GET')).statusCode, 405, name)
  }
})

test('valid requests do not proceed without an authenticated Firebase user', async () => {
  const text = 'Nhận xét đủ dài để giáo viên đọc và duyệt thủ công.'
  const requests = [
    [gradeAttempt, { classId: 'class1', assessmentId: 'quiz1', answers: { q1: 'A' }, durationSeconds: 5 }],
    [createInsight, { classId: 'class1', assessmentId: 'quiz1' }],
    [createStudentInsight, { classId: 'class1', assessmentId: 'quiz1', studentId: 'student1' }],
    [approveInsight, { classId: 'class1', assessmentId: 'quiz1', draft: text }],
    [approveStudentInsight, { classId: 'class1', assessmentId: 'quiz1', studentId: 'student1', draft: text }],
  ]
  for (const [handler, body] of requests) assert.equal((await call(handler, body)).statusCode, 401)
})

test('retired endpoints cannot bypass the workspace authorization path', async () => {
  for (const handler of [createClass, joinClass, publishAssessment]) assert.equal((await call(handler, { anything: true })).statusCode, 410)
})
