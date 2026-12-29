// Three-way merge: what the edit started from (base), what this device changed
// (patch) and what the cloud holds now (server).
export type Fields = Record<string, any>
const ISO = /^\d{4}-\d\d-\d\dT/

export function same(a: any, b: any): boolean {
  a = a ?? null; b = b ?? null
  if (a === b) return true
  if (typeof a === 'string' && typeof b === 'string' && ISO.test(a) && ISO.test(b)) return Date.parse(a) === Date.parse(b)
  return false
}

export interface Merge { rest: Fields; clash: Fields }

/** rest: edits that can safely go on top of the server row. clash: edits a person must decide on. */
export function merge(base: Fields | null, patch: Fields, server: Fields): Merge {
  const rest: Fields = {}, clash: Fields = {}
  const pending = Object.keys(patch).filter(k => !same(patch[k], server[k]))
  const theirs = Object.keys(server).filter(k => !SYSTEM.has(k) && !same(server[k], base?.[k]))
  // Deleting something that was edited elsewhere (or the reverse) is always a question.
  const deleteClash = pending.length > 0 &&
    ((pending.includes('deleted_at') && patch.deleted_at && theirs.length > 0) ||
     (server.deleted_at && !base?.deleted_at))
  for (const k of pending) (deleteClash || theirs.includes(k) ? clash : rest)[k] = patch[k]
  return { rest, clash }
}
export const SYSTEM = new Set(['id', 'version', 'seq', 'created_at', 'updated_at', 'user_id'])
