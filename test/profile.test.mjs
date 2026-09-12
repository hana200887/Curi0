import assert from 'node:assert/strict'
import test from 'node:test'
import { createProfileHandler } from '../api/profile.js'

function fixture(current) {
  let value = current
  const ref = { path: 'profiles/user1', get: async () => ({ exists: Boolean(value), data: () => structuredClone(value) }) }
  const db = { doc: () => ref, runTransaction: async (work) => work({ get: (item) => item.get(), create: (_item, next) => { value = structuredClone(next) } }) }
  const handler = createProfileHandler({ authenticate: async () => ({ uid: 'user1', db }) })
  return { value: () => value, call: async (body) => { const response = { statusCode: 200, setHeader() {}, status(code) { this.statusCode = code; return this }, json(body) { this.body = body; return this } }; await handler({ method: 'POST', body, headers: {} }, response); return response } }
}

test('profile role is established once and cannot be changed', async () => {
  const f = fixture()
  assert.deepEqual((await f.call({ role: 'student', displayName: 'Lan' })).body, { role: 'student' })
  assert.equal(f.value().role, 'student')
  assert.deepEqual((await f.call({ action: 'get' })).body, { role: 'student' })
  assert.equal((await f.call({ role: 'teacher', displayName: 'Lan' })).statusCode, 409)
})
