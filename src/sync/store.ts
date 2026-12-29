// Local copy + cloud sync.
//   memory  -> what the screen shows
//   IndexedDB -> survives reloads and works offline; holds the queue of unsent edits
//   Supabase -> the source of truth
import { openDB, type IDBPDatabase } from 'idb'
import { useSyncExternalStore } from 'react'
import { supabase } from '../lib/supabase'
import { TABLES, type TableName, type Tables } from '../lib/types'
import { merge, same, SYSTEM, type Fields } from './merge'

interface Rec { key: string; table: TableName; row: Fields }
interface Pending { key: string; table: TableName; id: string; base: Fields | null; patch: Fields; rev: number; at: number; error?: string }
export interface Conflict { key: string; table: TableName; id: string; server: Fields; mine: Fields; at: number }
export interface Status {
  ready: boolean; online: boolean; syncing: boolean; pending: number; failed: string[]
  error: string | null; lastSync: number | null; conflicts: Conflict[]
}

const PAGE = 500
const keyOf = (t: string, id: string) => `${t}/${id}`

let uid = ''
let db: IDBPDatabase | null = null
let channel: BroadcastChannel | null = null
let timer: ReturnType<typeof setTimeout> | undefined
let retry = 0
let cursor = 0
let queue: Promise<unknown> = Promise.resolve()
let teardown: (() => void)[] = []

const mem = Object.fromEntries(TABLES.map(t => [t, new Map()])) as Record<TableName, Map<string, Fields>>
const live = Object.fromEntries(TABLES.map(t => [t, []])) as unknown as Record<TableName, Fields[]>
let status: Status = blank()
const listeners = new Set<() => void>()

function blank(): Status {
  return { ready: false, online: navigator.onLine, syncing: false, pending: 0, failed: [], error: null, lastSync: null, conflicts: [] }
}
const emit = () => listeners.forEach(l => l())
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }
function setStatus(p: Partial<Status>) { status = { ...status, ...p }; emit() }
function refresh(tables: Iterable<TableName>) {
  for (const t of new Set(tables)) live[t] = [...mem[t].values()].filter(r => !r.deleted_at)
  emit()
}

export const useStatus = () => useSyncExternalStore(subscribe, () => status)
export function useTable<K extends TableName>(t: K): Tables[K][] {
  return useSyncExternalStore(subscribe, () => live[t]) as Tables[K][]
}
export const getRow = <K extends TableName>(t: K, id: string) => mem[t].get(id) as Tables[K] | undefined
export const allRows = <K extends TableName>(t: K) => [...mem[t].values()] as Tables[K][]

// ---------- editing ----------

/** Create (no id, or an unknown id) or change a record. Shows at once, then saves locally, then to the cloud. */
export function save<K extends TableName>(table: K, patch: Partial<Tables[K]>, id: string = crypto.randomUUID()): string {
  const clean: Fields = { ...patch }
  delete clean.id
  const now = mem[table].get(id)
  mem[table].set(id, { ...now, ...clean, id })
  refresh([table])
  setStatus({ pending: status.pending || 1 })
  enqueue(() => persist(table, id, clean))
  return id
}
export const remove = (table: TableName, id: string) => save(table, { deleted_at: new Date().toISOString() } as any, id)
export const restore = (table: TableName, id: string) => save(table, { deleted_at: null } as any, id)

function enqueue(job: () => Promise<unknown>) {
  queue = queue.then(job).catch(e => {
    console.error(e)
    setStatus({ error: 'This device could not store your last change. Keep this page open and copy anything important.' })
  })
}
/** Resolves when every edit so far is stored on this device. */
export const settled = () => queue

async function persist(table: TableName, id: string, patch: Fields) {
  if (!db) throw new Error('Local storage is closed')
  const key = keyOf(table, id)
  const tx = db.transaction(['records', 'outbox', 'conflicts'], 'readwrite')
  const rec: Rec | undefined = await tx.objectStore('records').get(key)
  const conflict: Conflict | undefined = await tx.objectStore('conflicts').get(key)
  let rest = patch
  if (conflict) {
    // While a conflict waits for a decision, edits to the disputed fields stay with "mine".
    const held = Object.keys(patch).filter(k => k in conflict.mine)
    if (held.length) {
      rest = Object.fromEntries(Object.entries(patch).filter(([k]) => !held.includes(k)))
      for (const k of held) conflict.mine[k] = patch[k]
      await tx.objectStore('conflicts').put(conflict)
    }
  }
  let row = rec?.row ?? { id }
  if (Object.keys(rest).length) {
    const old: Pending | undefined = await tx.objectStore('outbox').get(key)
    const next: Pending = old ?? { key, table, id, base: rec?.row ?? null, patch: {}, rev: 0, at: Date.now() }
    next.patch = { ...next.patch, ...rest }
    next.rev++
    delete next.error
    row = { ...row, ...rest, id }
    await tx.objectStore('outbox').put(next)
    await tx.objectStore('records').put({ key, table, row } satisfies Rec)
  }
  await tx.done
  await counts()
  channel?.postMessage([key])
  schedule(1200)
}

async function counts() {
  if (!db) return
  const out: Pending[] = await db.getAll('outbox')
  setStatus({
    pending: out.length,
    failed: out.filter(o => o.error).map(o => `${o.table.replace(/_/g, ' ')}: ${o.error}`),
    conflicts: await db.getAll('conflicts'),
  })
}

// ---------- conflicts ----------

export async function resolveConflict(c: Conflict, choice: 'mine' | 'theirs') {
  await queue
  const fresh: Conflict | undefined = await db!.get('conflicts', c.key)
  if (!fresh) return
  await db!.delete('conflicts', c.key)
  if (choice === 'mine') save(c.table, { ...(fresh.server.deleted_at && { deleted_at: null }), ...fresh.mine } as any, c.id)
  await queue
  await counts()
  channel?.postMessage([c.key])
}

// ---------- sync ----------

function schedule(ms: number) {
  clearTimeout(timer)
  timer = setTimeout(() => { void sync() }, ms)
}

let running: Promise<void> | null = null
export function sync(): Promise<void> {
  running ??= run().finally(() => { running = null })
  return running
}

async function run() {
  if (!db || !uid) return
  if (!navigator.onLine) { setStatus({ online: false }); return }
  const mine = uid
  setStatus({ syncing: true })
  let again = false
  try {
    await navigator.locks.request(`mylife-sync-${uid}`, async () => {
      await queue
      cursor = (await db!.get('meta', 'cursor')) ?? 0
      await push()
      await pull()
    })
    if (uid !== mine) return
    retry = 0
    const left: Pending[] = await db!.getAll('outbox')
    again = left.some(o => !o.error)
    await db!.put('meta', Date.now(), 'lastSync')
    setStatus({ error: null, online: true, lastSync: Date.now() })
  } catch (e: any) {
    if (uid !== mine) return
    retry++
    // The browser often claims to be online on dead Wi-Fi, so trust the failed request instead.
    const unreachable = isNetwork(e)
    setStatus({ online: !unreachable, error: unreachable ? null : explain(e) })
  }
  await counts()
  setStatus({ syncing: false })
  if (retry) schedule(Math.min(5000 * 2 ** (retry - 1), 120000))
  else if (again) schedule(300)
}

const isNetwork = (e: any) => !e?.code && /fetch|network|load failed|abort|timed? ?out/i.test(String(e?.message ?? e))

function explain(e: any): string {
  const m = String(e?.message ?? e), code = String(e?.code ?? '')
  if (/JWT|not signed in/i.test(m) || code === '42501' || code.startsWith('PGRST30')) return 'Your sign-in has expired. Sign out and in again; unsent changes are kept on this device.'
  if (code === 'PGRST202') return 'The database is missing the sync functions. Run the migrations in the setup guide.'
  if (/quota|read-only|disk/i.test(m)) return 'The cloud database is full or read-only. Changes are kept on this device. See Settings for the storage used.'
  return `The cloud returned an error: ${m}`
}

async function rpc(fn: string, args: Fields): Promise<any[]> {
  const { data, error } = await supabase.rpc(fn, args).abortSignal(AbortSignal.timeout(30000))
  if (error) throw error
  return data as any[]
}

async function push() {
  for (let pass = 0; pass < 5; pass++) {
    const all: Pending[] = await db!.getAll('outbox')
    const todo = all.filter(o => !o.error || pass === 0)
      .sort((a, b) => TABLES.indexOf(a.table) - TABLES.indexOf(b.table) || a.at - b.at)
    if (!todo.length) return
    for (let i = 0; i < todo.length; i += 100) {
      const part = todo.slice(i, i + 100)
      const res = await rpc('push_changes', {
        p_changes: part.map(o => ({ table: o.table, id: o.id, base: o.base?.version ?? 0, patch: o.patch })),
      })
      const tx = db!.transaction(['records', 'outbox', 'conflicts', 'meta'], 'readwrite')
      const seqs: number[] = []
      for (let j = 0; j < part.length; j++) {
        const sent = part[j], r = res[j]
        const cur: Pending = await tx.objectStore('outbox').get(sent.key)
        if (!cur) continue
        if (r.status === 'ok') {
          seqs.push(r.row.seq)
          const rest = cur.rev === sent.rev ? {} : Object.fromEntries(Object.entries(cur.patch).filter(([k, v]) => !same(v, r.row[k])))
          await settle(tx, cur, r.row, rest)
        } else if (r.status === 'conflict') {
          await reconcile(tx, cur, r.row)
        } else if (r.status === 'missing') {
          // The cloud no longer has it (for example after a restore): send the whole record again.
          const rec: Rec = await tx.objectStore('records').get(sent.key)
          const full = Object.fromEntries(Object.entries(rec.row).filter(([k]) => !SYSTEM.has(k)))
          await tx.objectStore('outbox').put({ ...cur, base: null, patch: { ...full, ...cur.patch }, rev: cur.rev + 1 })
        } else {
          await tx.objectStore('outbox').put({ ...cur, error: r.message })
        }
      }
      // Our own writes need not be downloaded again when nothing else happened in between.
      for (const s of seqs.sort((a, b) => a - b)) if (s === cursor + 1) cursor = s
      await tx.objectStore('meta').put(cursor, 'cursor')
      await tx.done
      await reload(part.map(p => p.key))
    }
  }
}

async function pull() {
  for (;;) {
    const rows = await rpc('pull_changes', { p_since: cursor, p_limit: PAGE })
    if (!rows.length) return
    const tx = db!.transaction(['records', 'outbox', 'conflicts', 'meta'], 'readwrite')
    const keys: string[] = []
    for (const { table, row } of rows as { table: TableName; row: Fields }[]) {
      const key = keyOf(table, row.id)
      keys.push(key)
      const rec: Rec | undefined = await tx.objectStore('records').get(key)
      if ((rec?.row.version ?? 0) > row.version) continue
      const cur: Pending | undefined = await tx.objectStore('outbox').get(key)
      if (cur) await reconcile(tx, cur, row)
      else await tx.objectStore('records').put({ key, table, row })
      const conflict: Conflict | undefined = await tx.objectStore('conflicts').get(key)
      if (conflict) await tx.objectStore('conflicts').put({ ...conflict, server: row })
    }
    cursor = rows[rows.length - 1].row.seq
    await tx.objectStore('meta').put(cursor, 'cursor')
    await tx.done
    await reload(keys)
    if (rows.length < PAGE) return
  }
}

async function reconcile(tx: any, cur: Pending, server: Fields) {
  const { rest, clash } = merge(cur.base, cur.patch, server)
  if (Object.keys(clash).length) {
    const old: Conflict | undefined = await tx.objectStore('conflicts').get(cur.key)
    await tx.objectStore('conflicts').put({ key: cur.key, table: cur.table, id: cur.id, server, mine: { ...old?.mine, ...clash }, at: Date.now() } satisfies Conflict)
  }
  await settle(tx, cur, server, rest)
}

/** Adopt the server row, keeping any edits that still have to be sent on top of it. */
async function settle(tx: any, cur: Pending, server: Fields, rest: Fields) {
  if (Object.keys(rest).length) {
    const { error: _, ...o } = cur
    await tx.objectStore('outbox').put({ ...o, base: server, patch: rest, rev: cur.rev + 1 })
  } else await tx.objectStore('outbox').delete(cur.key)
  await tx.objectStore('records').put({ key: cur.key, table: cur.table, row: { ...server, ...rest } })
}

async function reload(keys: string[], tell = true) {
  await queue
  const tx = db!.transaction('records')
  const recs: (Rec | undefined)[] = await Promise.all(keys.map(k => tx.store.get(k)))
  await tx.done
  for (const r of recs) if (r) mem[r.table].set(r.row.id, r.row)
  refresh(recs.flatMap(r => (r ? [r.table] : [])))
  if (tell) channel?.postMessage(keys)
}

// ---------- lifecycle ----------

export async function open(userId: string) {
  if (uid === userId) return
  await close()
  uid = userId
  db = await openDB(`mylife-${userId}`, 1, {
    upgrade(d) {
      d.createObjectStore('records', { keyPath: 'key' })
      d.createObjectStore('outbox', { keyPath: 'key' })
      d.createObjectStore('conflicts', { keyPath: 'key' })
      d.createObjectStore('meta')
    },
  })
  for (const r of (await db.getAll('records')) as Rec[]) mem[r.table].set(r.row.id, r.row)
  refresh(TABLES)
  const last = await db.get('meta', 'lastSync')
  setStatus({ lastSync: last ?? null, ready: last != null })
  await counts()
  void navigator.storage?.persist?.()

  channel = new BroadcastChannel(`mylife-${userId}`)
  channel.onmessage = e => { void reload(e.data, false).then(counts) }
  const on = (el: EventTarget, ev: string, f: () => void) => { el.addEventListener(ev, f); teardown.push(() => el.removeEventListener(ev, f)) }
  on(window, 'online', () => { retry = 0; schedule(0) })
  on(window, 'offline', () => setStatus({ online: false }))
  on(document, 'visibilitychange', () => schedule(document.visibilityState === 'visible' ? 0 : 50))
  const poll = setInterval(() => { if (document.visibilityState === 'visible') schedule(0) }, 60000)
  teardown.push(() => clearInterval(poll))

  // Another device changed something: fetch it now. Polling above covers us if this is unavailable.
  const rt = supabase.channel(`sync-${userId}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'sync_state', filter: `user_id=eq.${userId}` },
      (p: any) => { if ((p.new?.seq ?? 0) > cursor) schedule(300) })
    .subscribe()
  teardown.push(() => { void supabase.removeChannel(rt) })

  await sync()
  setStatus({ ready: true })
}

export async function close() {
  clearTimeout(timer)
  teardown.forEach(f => f()); teardown = []
  await queue
  await running
  channel?.close(); channel = null
  db?.close(); db = null
  uid = ''; cursor = 0; retry = 0
  for (const t of TABLES) mem[t].clear()
  status = blank()
  refresh(TABLES)
}

/** Remove this device's copy (used at sign-out). The cloud copy is untouched. */
export async function wipe() {
  const name = `mylife-${uid}`
  await close()
  await new Promise<void>(done => {
    const r = indexedDB.deleteDatabase(name)
    r.onsuccess = r.onerror = r.onblocked = () => done()
  })
}
