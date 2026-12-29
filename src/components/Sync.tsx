import { useState } from 'react'
import { AlertTriangle, Check, CloudOff, RefreshCw } from 'lucide-react'
import { resolveConflict, save, sync, useStatus, type Conflict } from '../sync/store'
import { rowTitle, TABLE_LABELS } from '../lib/types'
import { Dialog } from './ui'

export function SyncBadge() {
  const s = useStatus()
  const [open, setOpen] = useState(false)
  const [Icon, text, tone] =
    s.conflicts.length ? [AlertTriangle, `${s.conflicts.length} to review`, 'bad'] as const
    : s.error || s.failed.length ? [AlertTriangle, 'Sync error', 'bad'] as const
    : !s.online ? [CloudOff, s.pending ? `Offline, ${s.pending} waiting` : 'Offline', ''] as const
    : s.pending ? [RefreshCw, 'Saving…', ''] as const
    : [Check, s.lastSync ? 'Saved' : 'Loading…', ''] as const
  return <>
    <button onClick={() => setOpen(true)} data-sync={text} aria-live="polite"
      className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 text-sm font-semibold whitespace-nowrap max-md:min-h-11 ${tone ? 'bg-danger text-bg' : ''}`}><Icon size={16} />{text}</button>
    {open && <Dialog title="Sync" onClose={() => setOpen(false)} wide>
      <div className="space-y-4 pb-2">
        <p>{s.error ?? (s.online ? (s.pending ? 'Sending your changes to the cloud.' : 'Everything on this device is saved in the cloud.') : 'The cloud can’t be reached. Changes are kept on this device and sent when the connection returns. If your internet works and this lasts, the Supabase project may be paused: open its dashboard to resume it.')}</p>
        {s.failed.map(f => <p key={f} className="text-danger">Not accepted by the cloud: {f}</p>)}
        <p className="text-sm text-mute">{s.pending} waiting to be sent. {s.lastSync ? `Last synced ${new Date(s.lastSync).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}.` : 'Not synced yet.'}</p>
        {s.conflicts.map(c => <ConflictCard key={c.key} c={c} />)}
        <button className="btn-soft" disabled={s.syncing} onClick={() => sync()}><RefreshCw size={16} />Sync now</button>
      </div>
    </Dialog>}
  </>
}

const show = (k: string, v: any) => k === 'deleted_at' ? (v ? 'Deleted' : 'Kept') : k === 'completed_at' ? (v ? 'Done' : 'Not done') : v == null || v === '' ? 'Empty' : String(v)
export function ConflictCard({ c }: { c: Conflict }) {
  const keys = Object.keys(c.mine)
  if (c.server.deleted_at && !keys.includes('deleted_at')) keys.unshift('deleted_at')
  const both = c.table === 'journal_entries' && 'body' in c.mine
  return (
    <section className="rounded-xl border border-danger p-4">
      <h3 className="font-bold">{TABLE_LABELS[c.table]}: {rowTitle(c.server)}</h3>
      <p className="text-sm text-mute">This was changed on two devices. Nothing is lost until you choose.</p>
      {keys.map(k => (
        <div key={k} className="mt-3 grid gap-3 sm:grid-cols-2">
          {([['This device', c.mine[k]], ['Other device', c.server[k]]] as const).map(([l, v]) => (
            <div key={l}><p className="text-sm font-semibold">{l}, {k.replace(/_at$/, '').replace(/_/g, ' ')}</p>
              <p className="max-h-48 overflow-y-auto rounded-lg bg-soft p-2.5 text-[15px] whitespace-pre-wrap">{show(k, v)}</p></div>))}
        </div>))}
      <div className="mt-4 flex flex-wrap gap-2">
        <button className="btn-line" onClick={() => resolveConflict(c, 'mine')}>Keep this device’s</button>
        <button className="btn-line" onClick={() => resolveConflict(c, 'theirs')}>Keep the other</button>
        {both && <button className="btn-main" onClick={async () => {
          save('journal_entries', { entry_date: c.server.entry_date, kind: c.server.kind, title: `${c.mine.title ?? c.server.title} (other version)`.trim(), body: c.mine.body })
          await resolveConflict(c, 'theirs')
        }}>Keep both</button>}
      </div>
    </section>
  )
}
