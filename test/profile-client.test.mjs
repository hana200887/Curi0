import assert from 'node:assert/strict'
import test from 'node:test'
import { establishProfile } from '../src/profile-client.js'

test('profile establishment refreshes the Firebase token and retries one transient authentication rejection', async () => {
  const tokenRefreshes = []
  let calls = 0
  const result = await establishProfile({
    getIdToken: async (forceRefresh) => { tokenRefreshes.push(forceRefresh); return `token-${calls}` },
    role: 'teacher',
    displayName: 'Cô Lan',
    wait: async () => {},
    fetchImpl: async () => {
      calls += 1
      return calls === 1
        ? new Response(JSON.stringify({ error: 'AUTHENTICATION_REQUIRED' }), { status: 401 })
        : new Response(JSON.stringify({ role: 'teacher' }), { status: 200 })
    },
  })

  assert.deepEqual(result, { role: 'teacher' })
  assert.deepEqual(tokenRefreshes, [true, true])
})

test('profile establishment reports a role conflict without retrying or exposing server details', async () => {
  let calls = 0
  await assert.rejects(
    establishProfile({
      getIdToken: async () => 'token',
      role: 'student',
      displayName: 'Minh',
      fetchImpl: async () => { calls += 1; return new Response(JSON.stringify({ error: 'ROLE_CONFLICT' }), { status: 409 }) },
    }),
    { message: 'Tài khoản này đã được thiết lập với vai trò khác.' },
  )
  assert.equal(calls, 1)
})
