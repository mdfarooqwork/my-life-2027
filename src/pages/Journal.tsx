import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft, CalendarDays, ChevronLeft, ChevronRight, Download, List, Maximize2, Minimize2, Plus, Search, Trash2 } from 'lucide-react'
import type { JournalEntry } from '../lib/types'
import { getRow, remove, save, useStatus, useTable } from '../sync/store'
import { addMonths, fmt, monday, monthGrid, monthOf, today, weekLabel } from '../lib/dates'
import { journalMarkdown, download } from '../lib/backup'
import { deleted, Dialog } from '../components/ui'
import { ConflictCard } from '../components/Sync'

const heading = (e: Pick<JournalEntry, 'kind' | 'entry_date'>) =>
  e.kind === 'weekly' ? `Week of ${weekLabel(monday(e.entry_date))}` : fmt(e.entry_date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })

export function Journal() {
  const entries = useTable('journal_entries')
  const [open, setOpen] = useState<string | null>(null)
  const [view, setView] = useState<'list' | 'calendar'>('list')
  const [q, setQ] = useState(''), [day, setDay] = useState(''), [kind, setKind] = useState<'all' | 'daily' | 'weekly'>('all')
  const [month, setMonth] = useState(monthOf(today()))
  const [fresh, setFresh] = useState(false)
  const [focus, setFocus] = useState(false)

  // A blank entry is only stored once something is written in it.
  const create = (entry_date: string, k: 'daily' | 'weekly') => { setDraft({ id: crypto.randomUUID(), entry_date, kind: k, title: '', body: '' }); setFresh(false) }
  const [draft, setDraft] = useState<JournalEntry | null>(null)
  const current = open ? entries.find(e => e.id === open) : draft ? entries.find(e => e.id === draft.id) ?? draft : null

  const words = q.toLowerCase().split(/\s+/).filter(Boolean)
  const found = entries
    .filter(e => (kind === 'all' || e.kind === kind) && (!day || e.entry_date === day) && words.every(w => `${e.title} ${e.body} ${heading(e)}`.toLowerCase().includes(w)))
    .sort((a, b) => b.entry_date.localeCompare(a.entry_date) || (b.created_at ?? '9').localeCompare(a.created_at ?? '9'))

  const back = () => { setOpen(null); setDraft(null); setFocus(false) }
  const pick = (id: string) => { setDraft(null); setOpen(id) }
  const onDay = (d: string) => { const e = entries.filter(x => x.entry_date === d); if (e.length === 1) pick(e[0].id); else if (e.length) { setDay(d); setView('list') } else create(d, 'daily') }

  if (current && focus) return <div className="fixed inset-0 z-40 overflow-y-auto bg-bg pt-[env(safe-area-inset-top)]"><Editor key={current.id} entry={current} focus onFocus={() => setFocus(false)} onBack={back} /></div>
  return (
    <div className="flex h-full">
      <section aria-label="Entries" className={`flex w-full flex-col border-line lg:w-88 lg:shrink-0 lg:border-r ${current ? 'max-lg:hidden' : ''}`}>
        <div className="space-y-2.5 px-4 pt-4 pb-3">
          <div className="flex items-center justify-between gap-2"><h1 className="text-3xl font-extrabold tracking-tight">Journal</h1>
            <button className="btn-main" onClick={() => setFresh(true)}><Plus size={18} />Write</button></div>
          <label className="relative block"><Search size={18} className="absolute top-3.5 left-3 text-mute" /><input className="field !pl-10" type="search" aria-label="Search entries" placeholder="Search your words" value={q} onChange={e => { setQ(e.target.value); if (e.target.value) setView('list') }} /></label>
          <div className="flex flex-wrap items-center gap-1.5">
            <button className="chip" aria-pressed={view === 'list'} onClick={() => setView('list')}><List size={16} />Timeline</button>
            <button className="chip" aria-pressed={view === 'calendar'} onClick={() => setView('calendar')}><CalendarDays size={16} />Calendar</button>
            <button className="icon-btn ml-auto" aria-label="Export journal as text" disabled={!entries.length} onClick={() => download(`journal-${today()}.md`, journalMarkdown(entries), 'text/markdown')}><Download size={18} /></button>
          </div>
          {view === 'list' && <div className="flex gap-2"><input className="field" type="date" aria-label="Show one date" value={day} onChange={e => setDay(e.target.value)} />
            <select className="field" aria-label="Kind of entry" value={kind} onChange={e => setKind(e.target.value as any)}><option value="all">All entries</option><option value="daily">Daily</option><option value="weekly">Weekly</option></select></div>}
        </div>
        {view === 'calendar' ? (
          <div className="px-4 pb-6">
            <div className="flex items-center justify-between"><button className="icon-btn" aria-label="Previous month" onClick={() => setMonth(addMonths(month, -1))}><ChevronLeft /></button>
              <h2 className="font-bold">{fmt(month + '-01', { month: 'long', year: 'numeric' })}</h2><button className="icon-btn" aria-label="Next month" onClick={() => setMonth(addMonths(month, 1))}><ChevronRight /></button></div>
            <div className="mt-2 grid grid-cols-7 gap-1 text-center text-[13px] text-mute">{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(d => <span key={d}>{d}</span>)}</div>
            <div className="mt-1 grid grid-cols-7 gap-1">{monthGrid(month).map(d => {
              const n = entries.filter(e => e.entry_date === d).length
              return <button key={d} onClick={() => onDay(d)} aria-label={`${fmt(d, { day: 'numeric', month: 'long' })}, ${n ? `${n} written` : 'write'}`}
                className={`h-11 rounded-lg font-semibold ${n ? 'bg-accent text-bg' : 'hover:bg-soft'} ${monthOf(d) !== month ? 'opacity-35' : ''} ${d === today() ? 'ring-2 ring-ink' : ''}`}>{fmt(d, { day: 'numeric' })}</button>
            })}</div>
          </div>
        ) : (
          <ol className="min-h-0 flex-1 overflow-y-auto pb-4">
            {found.slice(0, 300).map((e, i) => <li key={e.id}>
              {(i === 0 || monthOf(found[i - 1].entry_date) !== monthOf(e.entry_date)) && <h2 className="px-4 pt-3 pb-1 text-sm font-semibold text-mute">{fmt(e.entry_date, { month: 'long', year: 'numeric' })}</h2>}
              <button onClick={() => pick(e.id)} aria-current={current?.id === e.id} className={`flex w-full gap-3 px-4 py-2.5 text-left hover:bg-soft ${current?.id === e.id ? 'bg-soft' : ''}`}>
                <span className="w-9 shrink-0 text-center"><span className="block text-2xl leading-none font-extrabold">{fmt(e.entry_date, { day: 'numeric' })}</span><span className="text-[13px] text-mute">{e.kind === 'weekly' ? 'Week' : fmt(e.entry_date, { weekday: 'short' })}</span></span>
                <span className="min-w-0"><span className="block truncate font-semibold">{e.title || e.body.trim().split('\n')[0] || 'Empty entry'}</span><span className="line-clamp-2 text-[15px] text-mute">{snippet(e, words)}</span></span>
              </button></li>)}
            {!found.length && <li className="px-4 py-8 text-mute">{entries.length ? 'No entries match.' : 'Nothing written yet. Press Write and begin anywhere.'}</li>}
          </ol>)}
      </section>
      {current ? <div className="min-w-0 flex-1 overflow-y-auto"><Editor key={current.id} entry={current} onFocus={() => setFocus(true)} onBack={back} /></div>
        : <div className="hidden flex-1 place-content-center bg-soft p-10 text-center text-mute lg:grid">Choose an entry, or press Write.</div>}
      {fresh && <NewEntry onClose={() => setFresh(false)} onCreate={(d, k) => { setOpen(null); create(d, k) }} />}
    </div>
  )
}

function snippet(e: JournalEntry, words: string[]) {
  const at = words.length ? e.body.toLowerCase().indexOf(words[0]) : -1
  return at > 60 ? '…' + e.body.slice(at - 30, at + 120) : e.body.slice(0, 140)
}

function NewEntry({ onCreate, onClose }: { onCreate(d: string, k: 'daily' | 'weekly'): void; onClose(): void }) {
  const [d, setD] = useState(today())
  return <Dialog title="New entry" onClose={onClose}>
    <label className="text-sm font-medium text-mute">Date<input className="field mt-1" type="date" value={d} onChange={e => setD(e.target.value)} /></label>
    <div className="mt-4 flex gap-2 pb-2"><button className="btn-main flex-1" disabled={!d} onClick={() => onCreate(d, 'daily')}>Daily entry</button><button className="btn-line flex-1" disabled={!d} onClick={() => onCreate(d, 'weekly')}>Weekly reflection</button></div>
  </Dialog>
}

function Editor({ entry, focus, onFocus, onBack }: { entry: JournalEntry; focus?: boolean; onFocus(): void; onBack(): void }) {
  const conflict = useStatus().conflicts.find(c => c.table === 'journal_entries' && c.id === entry.id)
  const [v, setV] = useState({ title: entry.title, body: entry.body })
  const dirty = useRef<Partial<JournalEntry>>({}), timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const area = useRef<HTMLTextAreaElement>(null)
  const [saved, setSaved] = useState(true)

  const flush = useCallback(() => {
    clearTimeout(timer.current)
    const p = dirty.current
    if (!Object.keys(p).length) return
    dirty.current = {}
    const isNew = !getRow('journal_entries', entry.id)
    save('journal_entries', isNew ? { entry_date: entry.entry_date, kind: entry.kind, title: '', body: '', ...p } : p, entry.id)
    setSaved(true)
  }, [entry.id, entry.entry_date, entry.kind])

  const type = (p: Partial<Pick<JournalEntry, 'title' | 'body'>>) => {
    setV(o => ({ ...o, ...p })); dirty.current = { ...dirty.current, ...p }; setSaved(false)
    clearTimeout(timer.current); timer.current = setTimeout(flush, 500)
  }
  useEffect(() => {
    const hide = () => { if (document.visibilityState === 'hidden') flush() }
    document.addEventListener('visibilitychange', hide); window.addEventListener('pagehide', flush)
    return () => { document.removeEventListener('visibilitychange', hide); window.removeEventListener('pagehide', flush); flush() }
  }, [flush])
  // Text written on another device appears here unless there is unsaved typing.
  useEffect(() => { if (!Object.keys(dirty.current).length) setV({ title: entry.title, body: entry.body }) }, [entry.title, entry.body])
  useEffect(() => { const a = area.current; if (a) { const p = a.closest('.overflow-y-auto'), top = p?.scrollTop; a.style.height = 'auto'; a.style.height = a.scrollHeight + 'px'; if (p && top != null) p.scrollTop = top } }, [v.body, conflict])
  useEffect(() => { if (!entry.body) area.current?.focus() }, []) // eslint-disable-line

  const words = v.body.trim() ? v.body.trim().split(/\s+/).length : 0
  const stored = !!getRow('journal_entries', entry.id)
  return (
    <article className="mx-auto flex min-h-full max-w-2xl flex-col px-5 pt-3 pb-16">
      <div className="flex items-center gap-1 text-sm text-mute">
        {!focus && <button className="icon-btn -ml-2 lg:hidden" aria-label="Back to entries" onClick={onBack}><ArrowLeft size={20} /></button>}
        <span className="flex-1">{words} {words === 1 ? 'word' : 'words'}{!saved && ', saving…'}</span>
        {stored && !focus && <button className="icon-btn" aria-label="Delete entry" onClick={() => { dirty.current = {}; remove('journal_entries', entry.id); deleted('Entry', [['journal_entries', entry.id]]); onBack() }}><Trash2 size={18} /></button>}
        <button className="icon-btn" aria-label={focus ? 'Leave full screen' : 'Write full screen'} onClick={() => { flush(); onFocus() }}>{focus ? <Minimize2 size={18} /> : <Maximize2 size={18} />}</button>
      </div>
      <p className="mt-3 text-mute">{heading(entry)}</p>
      {conflict ? <div className="mt-4"><ConflictCard c={conflict} /></div> : <>
        <input aria-label="Title (optional)" placeholder="Title (optional)" value={v.title} onChange={e => type({ title: e.target.value })} className="mt-1 w-full bg-transparent font-read text-3xl font-semibold outline-none placeholder:text-mute/60" />
        <textarea ref={area} aria-label="Journal entry" placeholder="Write freely…" value={v.body} onChange={e => type({ body: e.target.value })} onBlur={flush}
          className="mt-4 min-h-[50vh] w-full flex-1 resize-none bg-transparent font-read text-[18px] leading-[1.75] outline-none placeholder:text-mute/60" /></>}
    </article>)
}
