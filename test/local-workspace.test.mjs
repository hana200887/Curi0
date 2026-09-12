import test from 'node:test'
import assert from 'node:assert/strict'
import { readWorkspace, writeWorkspace } from '../src/local-workspace.js'

const state = { classes: [{ id: 'local-1', name: 'Lớp 11A', archived: false, joinCode: '', assessments: [] }] }
test('local authoring roundtrips across reload without inventing results', () => {
  let stored = null
  const storage = { getItem: () => stored, setItem: (_key, value) => { stored = value } }
  assert.deepEqual(readWorkspace(storage), { classes: [] })
  writeWorkspace(storage, state)
  assert.deepEqual(readWorkspace(storage), state)
  assert.equal(state.classes[0].assessments.length, 0)
})
test('corrupt storage and write failures are surfaced, not replaced by success', () => {
  assert.throws(() => readWorkspace({ getItem: () => '{broken' }))
  assert.throws(() => readWorkspace({ getItem: () => '{"classes":false}' }))
  assert.throws(() => writeWorkspace({ setItem: () => { throw Error('quota') } }, state), /quota/)
  assert.throws(() => writeWorkspace({ setItem: () => {} }, { classes: [{ id: '../bad' }] }))
})
test('stale tabs cannot overwrite a newer saved workspace', () => {
  const storage = { getItem: () => JSON.stringify(state), setItem: () => assert.fail('must not overwrite') }
  assert.throws(() => writeWorkspace(storage, { classes: [] }, { classes: [] }), /khác/)
})
test('draft content is validated before saving and survives reload', () => {
  const draft = { id: 'draft-1', title: 'Kiểm tra kiến thức', durationMinutes: 45, status: 'draft', questions: [{ id: 'q1', topic: 'Vật lý', prompt: 'Đơn vị tần số là gì?', choices: ['Hertz', 'Mét', 'Giây', 'Newton'], correctChoice: 'A' }] }
  const valid = { classes: [{ ...state.classes[0], assessments: [draft] }] }
  let value = null
  const storage = { getItem: () => value, setItem: (_key, next) => { value = next } }
  writeWorkspace(storage, valid, { classes: [] })
  assert.deepEqual(readWorkspace(storage), valid)
  for (const change of [{ id: null }, { status: 'published' }, { questions: [] }]) assert.throws(() => writeWorkspace(storage, { classes: [{ ...state.classes[0], assessments: [{ ...draft, ...change }] }] }))
  assert.throws(() => writeWorkspace(storage, { classes: [state.classes[0], state.classes[0]] }))
  assert.throws(() => writeWorkspace(storage, { classes: [{ ...state.classes[0], assessments: [draft, draft] }] }))
})
