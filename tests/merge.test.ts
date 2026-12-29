import test from 'node:test'
import assert from 'node:assert/strict'
import { merge, same } from '../src/sync/merge.ts'

const base = { id: '1', version: 1, title: 'Gym', notes: '', completed_at: null, deleted_at: null }

test('edits to different fields combine', () => {
  const r = merge(base, { notes: 'legs' }, { ...base, version: 2, title: 'Gym A' })
  assert.deepEqual(r, { rest: { notes: 'legs' }, clash: {} })
})
test('edits to the same field are a conflict', () => {
  const r = merge(base, { title: 'Mine' }, { ...base, version: 2, title: 'Theirs' })
  assert.deepEqual(r, { rest: {}, clash: { title: 'Mine' } })
})
test('a retried upload that already arrived is not a conflict', () => {
  const r = merge(base, { completed_at: '2027-01-01T10:00:00.000Z' }, { ...base, version: 2, completed_at: '2027-01-01T10:00:00+00:00' })
  assert.deepEqual(r, { rest: {}, clash: {} })
})
test('deleting something edited elsewhere asks first', () => {
  const r = merge(base, { deleted_at: '2027-01-01T10:00:00Z' }, { ...base, version: 2, title: 'New' })
  assert.deepEqual(Object.keys(r.clash), ['deleted_at'])
})
test('editing something deleted elsewhere asks first', () => {
  const r = merge(base, { notes: 'x' }, { ...base, version: 2, deleted_at: '2027-01-01T10:00:00Z' })
  assert.deepEqual(r.clash, { notes: 'x' })
})
test('null and missing are equal', () => assert.ok(same(null, undefined)))
