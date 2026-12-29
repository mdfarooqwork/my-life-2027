import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../lib/auth'
import { supabase } from '../lib/supabase'
import { allRows, restore, save, useStatus, useTable } from '../sync/store'
import { rowTitle, TABLE_LABELS, TABLES, type JournalEntry, type TableName } from '../lib/types'
import { backupJson, csv, download, journalMarkdown, restoreBackup } from '../lib/backup'
import { today } from '../lib/dates'
import { Bar, Dialog, Page, toast } from '../components/ui'

const LIMIT = 500 * 1024 * 1024 // Supabase Free database size
export function Settings() {
  const { user, signOut } = useAuth(), s = useStatus()
  const profile = useTable('profiles')[0]
  const [table, setTable] = useState<TableName>('scheduled_tasks'), [used, setUsed] = useState<number | null>(null), [leaving, setLeaving] = useState(false), [trash, setTrash] = useState(false)
  const file = useRef<HTMLInputElement>(null), [install, setInstall] = useState<any>(prompt0)
  useEffect(() => { supabase.rpc('storage_used').then(({ data }) => { if (typeof data === 'number') setUsed(data) }) }, [])
  useEffect(() => { const f = () => setInstall(prompt0); window.addEventListener('mylife-install', f); return () => window.removeEventListener('mylife-install', f) }, [])
  const set = (p: { display_name?: string; currency?: string }) => save('profiles', { ...(profile ? {} : { display_name: '', currency: 'INR' }), ...p }, user!.id)
  const gone = trash ? TABLES.flatMap(t => allRows(t).filter(r => r.deleted_at).map(r => ({ t, r: r as any }))).sort((a, b) => b.r.deleted_at.localeCompare(a.r.deleted_at)).slice(0, 200) : []
  const h = 'mb-3 text-xl font-bold'
  return (
    <Page title="Settings"><div className="max-w-xl space-y-9">
      <section><h2 className={h}>Account</h2><p className="mb-3 text-mute">{user!.email}</p>
        <div className="grid grid-cols-2 gap-3"><label className="text-sm font-medium text-mute">Name<input key={profile?.display_name} className="field mt-1" defaultValue={profile?.display_name ?? ''} onBlur={e => { if (e.target.value !== (profile?.display_name ?? '')) set({ display_name: e.target.value }) }} /></label>
          <label className="text-sm font-medium text-mute">Currency<select className="field mt-1" value={profile?.currency ?? 'INR'} onChange={e => set({ currency: e.target.value })}>{['INR', 'USD', 'EUR', 'GBP', 'AED', 'SGD', 'AUD', 'CAD', 'JPY'].map(c => <option key={c}>{c}</option>)}</select></label></div>
        <button className="btn-line mt-4" onClick={async () => { if (s.pending || s.conflicts.length) setLeaving(true); else await signOut() }}>Sign out</button></section>

      <section><h2 className={h}>Install the app</h2>
        {matchMedia('(display-mode: standalone)').matches ? <p className="text-mute">Installed on this device.</p> : install
          ? <button className="btn-main" onClick={() => { install.prompt(); setInstall(null) }}>Install on this device</button>
          : <p className="text-mute">On Android, open Chrome’s menu and choose Add to Home screen or Install app. On a laptop, use the install icon in the address bar.</p>}</section>

      <section><h2 className={h}>Backup</h2><p className="mb-3 text-mute">The free cloud plan doesn’t include backups you can download. Save a full backup regularly and keep it somewhere private: it contains your journal in plain text.</p>
        <div className="flex flex-wrap gap-2"><button className="btn-main" onClick={() => { download(`my-life-backup-${today()}.json`, backupJson(), 'application/json'); try { localStorage.setItem('mylife-backup', today()) } catch {} }}>Download full backup</button>
          <button className="btn-line" onClick={() => file.current!.click()}>Restore from backup</button>
          <button className="btn-line" onClick={() => download(`journal-${today()}.md`, journalMarkdown(allRows('journal_entries').filter(e => !e.deleted_at) as JournalEntry[]), 'text/markdown')}>Journal as text</button></div>
        <input ref={file} type="file" accept=".json,application/json" hidden aria-label="Backup file" onChange={async e => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; try { const r = restoreBackup(await f.text(), user!.id); toast(`${r.added} records restored, ${r.kept} already here`) } catch (x: any) { toast(x.message) } }} />
        <div className="mt-3 flex gap-2"><select className="field" aria-label="Records to export" value={table} onChange={e => setTable(e.target.value as TableName)}>{TABLES.map(t => <option key={t} value={t}>{TABLE_LABELS[t]}</option>)}</select><button className="btn-line shrink-0" onClick={() => download(`${table}-${today()}.csv`, csv(table), 'text/csv')}>Export CSV</button></div></section>

      <section><h2 className={h}>Deleted records</h2><p className="mb-3 text-mute">Deleted records can be put back.</p><button className="btn-line" onClick={() => setTrash(true)}>Show deleted records</button></section>

      <section><h2 className={h}>Cloud storage</h2>{used == null ? <p className="text-mute">Available when you’re online.</p> : <><p className="mb-2">{(used / 1048576).toFixed(1)} MB of 500 MB on the free plan</p><Bar value={used / LIMIT * 100} />
        {used > LIMIT * .8 && <p className="mt-2 text-danger">You’re close to the free limit. The free plan does not charge you: the database becomes read-only instead. Download a backup, then follow “When space runs out” in docs/BACKUP.md.</p>}</>}</section>

      {trash && <Dialog title="Deleted records" onClose={() => setTrash(false)}>{gone.length ? <ul className="divide-y divide-line">{gone.map(({ t, r }) => <li key={t + r.id} className="flex min-h-13 items-center gap-3"><span className="min-w-0 flex-1"><span className="block truncate font-semibold">{rowTitle(r)}</span><span className="text-sm text-mute">{TABLE_LABELS[t]}</span></span><button className="btn-soft" onClick={() => { restore(t, r.id) }}>Restore</button></li>)}</ul> : <p className="py-4 text-mute">Nothing deleted.</p>}</Dialog>}
      {leaving && <Dialog title="Unsent changes" onClose={() => setLeaving(false)}><p className="mb-4">{s.pending} changes and {s.conflicts.length} conflicts exist only on this device. Signing out removes them.</p>
        <div className="flex flex-wrap gap-2 pb-2"><button className="btn-main" onClick={() => setLeaving(false)}>Stay signed in</button><button className="btn-line text-danger" onClick={() => void signOut()}>Sign out and lose them</button></div></Dialog>}
    </div></Page>)
}

// The browser offers installation once, early on; keep the offer for the button above.
let prompt0: any = null
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); prompt0 = e; window.dispatchEvent(new Event('mylife-install')) })
