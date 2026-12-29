import { useState, type ReactNode } from 'react'
import { Plus } from 'lucide-react'
import type { TableName, Tables } from '../lib/types'
import { remove, save, useTable } from '../sync/store'
import { dur, fmt, monday, monthOf, today } from '../lib/dates'
import { useMoney } from '../lib/money'
import { Bar, deleted, Empty, FormDialog, Page, Stats, type Field } from '../components/ui'

const by = <T,>(f: (t: T) => string | null | undefined, desc = true) => (a: T, b: T) => (desc ? 1 : -1) * (f(b) ?? '').localeCompare(f(a) ?? '')
export const sum = <T,>(l: T[], f: (t: T) => number | null) => l.reduce((a, x) => a + (f(x) ?? 0), 0)
const full = (d: string) => fmt(d, { day: 'numeric', month: 'short', year: 'numeric' })

/** A list with add, edit, delete and an optional status filter. */
export function Tracker<K extends TableName>({ table, title, add, fields, defaults, empty, sort, stats, row, statuses, children }: {
  table: K; title: string; add: string; fields: Field[]; defaults: () => Partial<Tables[K]>; empty: string
  sort: (a: Tables[K], b: Tables[K]) => number; stats?: (r: Tables[K][]) => [string, ReactNode][]
  row: (r: Tables[K]) => { title: string; sub?: ReactNode; end?: ReactNode; progress?: number }; statuses?: [string, string][]; children?: ReactNode
}) {
  const rows = useTable(table)
  const [form, setForm] = useState<Partial<Tables[K]> | null>(null), [filter, setFilter] = useState(''), [limit, setLimit] = useState(100)
  const list = rows.filter(r => !filter || (r as any).status === filter).sort(sort)
  return (
    <Page title={title} action={<button className="btn-main" onClick={() => setForm(defaults())}><Plus size={18} />{add}</button>}>
      {rows.length > 0 && stats && <Stats items={stats(rows)} />}
      {children}
      {statuses && rows.length > 0 && <div className="mb-3 flex flex-wrap gap-1.5">{[['', 'All'], ...statuses].map(([k, l]) => <button key={k} className="chip" aria-pressed={filter === k} onClick={() => setFilter(k)}>{l}</button>)}</div>}
      {!list.length ? <Empty>{rows.length ? 'Nothing here with that status.' : empty}</Empty> : <ul className="divide-y divide-line border-y border-line">
        {list.slice(0, limit).map(r => {
          const x = row(r)
          return <li key={r.id}><button className="flex min-h-14 w-full items-center gap-4 px-1 py-2.5 text-left hover:bg-soft" onClick={() => setForm(r)}>
            <span className="min-w-0 flex-1"><span className="block font-semibold">{x.title}</span>{x.sub && <span className="line-clamp-2 text-[15px] text-mute">{x.sub}</span>}
              {x.progress != null && <span className="mt-1.5 block max-w-sm"><Bar value={x.progress} /></span>}</span>
            {x.end && <span className="shrink-0 text-right font-semibold">{x.end}</span>}</button></li>
        })}</ul>}
      {list.length > limit && <button className="btn-soft mt-3" onClick={() => setLimit(limit + 200)}>Show more</button>}
      {form && <FormDialog title={form.id ? 'Edit' : add} fields={fields} initial={form} onClose={() => setForm(null)}
        onSave={v => { save(table, v as any, form.id) }} onDelete={form.id ? () => { remove(table, form.id!); deleted('Record', [[table, form.id!]]) } : undefined} />}
    </Page>)
}
const join = (...x: (string | number | null | undefined | false)[]) => x.filter(Boolean).join(', ')
const label = (o: [string, string][], k: string) => o.find(x => x[0] === k)?.[1] ?? k

const PS: [string, string][] = [['active', 'Active'], ['idea', 'Idea'], ['paused', 'Paused'], ['done', 'Done']]
export function Projects() {
  const goals = useTable('goals'), time = useTable('time_entries')
  return <Tracker table="projects" title="Projects" add="Add project" empty="Add a project to track its progress and the time you put in." statuses={PS} defaults={() => ({ status: 'active', progress: 0 })} sort={by(p => p.updated_at ?? '9')}
    fields={[{ key: 'name', label: 'Name', required: true }, { key: 'status', label: 'Status', type: 'select', options: PS, required: true, half: true }, { key: 'progress', label: 'Progress (%)', type: 'number', min: 0, max: 100, required: true, half: true },
      { key: 'due_date', label: 'Due date', type: 'date', half: true }, { key: 'goal_id', label: 'Goal', type: 'select', options: goals.map(g => [g.id, g.title]), half: true }, { key: 'description', label: 'Description', type: 'textarea' }]}
    row={p => { const m = sum(time.filter(t => t.project_id === p.id), t => t.minutes); return { title: p.name, sub: join(label(PS, p.status), p.due_date && `due ${full(p.due_date)}`, m > 0 && `${dur(m)} logged`), end: `${p.progress}%`, progress: p.progress } }} />
}
export function TimeLog() {
  const projects = useTable('projects')
  return <Tracker table="time_entries" title="Time" add="Log time" empty="Log what you spent time on. Entries are always added by you." defaults={() => ({ entry_date: today(), category: 'Personal', minutes: 30 })} sort={by(t => t.entry_date + (t.created_at ?? '9'))}
    stats={r => [['Today', dur(sum(r.filter(t => t.entry_date === today()), t => t.minutes))], ['This week', dur(sum(r.filter(t => monday(t.entry_date) === monday(today())), t => t.minutes))], ['This month', dur(sum(r.filter(t => monthOf(t.entry_date) === monthOf(today())), t => t.minutes))]]}
    fields={[{ key: 'title', label: 'What did you do?', required: true }, { key: 'entry_date', label: 'Date', type: 'date', required: true, half: true }, { key: 'minutes', label: 'Minutes', type: 'number', min: 1, max: 1440, required: true, half: true },
      { key: 'category', label: 'Category', type: 'category', half: true }, { key: 'project_id', label: 'Project', type: 'select', options: projects.map(p => [p.id, p.name]), half: true }, { key: 'note', label: 'Note', type: 'textarea' }]}
    row={t => ({ title: t.title, sub: join(full(t.entry_date), t.category, projects.find(p => p.id === t.project_id)?.name, t.note), end: dur(t.minutes) })} />
}
const BS: [string, string][] = [['reading', 'Reading'], ['to_read', 'To read'], ['finished', 'Finished'], ['stopped', 'Stopped']]
export function Reading() {
  return <Tracker table="books" title="Reading" add="Add book" empty="Add the book you’re reading, or one you want to read." statuses={BS} defaults={() => ({ status: 'reading', current_page: 0, started_on: today() })} sort={by(b => b.updated_at ?? '9')}
    stats={r => [['Reading now', r.filter(b => b.status === 'reading').length], [`Finished in ${today().slice(0, 4)}`, r.filter(b => b.status === 'finished' && b.finished_on?.startsWith(today().slice(0, 4))).length], ['On the list', r.filter(b => b.status === 'to_read').length]]}
    fields={[{ key: 'title', label: 'Title', required: true }, { key: 'author', label: 'Author' }, { key: 'status', label: 'Status', type: 'select', options: BS, required: true }, { key: 'current_page', label: 'Current page', type: 'number', min: 0, required: true, half: true }, { key: 'total_pages', label: 'Total pages', type: 'number', min: 1, half: true },
      { key: 'started_on', label: 'Started', type: 'date', half: true }, { key: 'finished_on', label: 'Finished', type: 'date', half: true }, { key: 'rating', label: 'Rating', type: 'rating' }, { key: 'notes', label: 'Notes', type: 'textarea' }]}
    row={b => ({ title: b.title, sub: join(b.author, label(BS, b.status), b.finished_on && `finished ${full(b.finished_on)}`, b.rating && `rated ${b.rating}/5`), end: b.total_pages ? `${b.current_page}/${b.total_pages}` : undefined, progress: b.status === 'reading' && b.total_pages ? b.current_page / b.total_pages * 100 : undefined })} />
}
export function Fitness() {
  return <Tracker table="fitness_logs" title="Fitness" add="Add record" empty="Log a workout, a run or your weight." defaults={() => ({ log_date: today() })} sort={by(f => f.log_date + (f.created_at ?? '9'))}
    stats={r => { const w = r.filter(f => f.weight_kg).sort(by(f => f.log_date)), wk = r.filter(f => monday(f.log_date) === monday(today())); return [['Active this week', dur(sum(wk, f => f.minutes))], ['Distance this week', `${+sum(wk, f => f.distance_km).toFixed(1)} km`], ...(w.length ? [['Latest weight', `${w[0].weight_kg} kg`] as [string, string]] : [])] }}
    fields={[{ key: 'title', label: 'Activity', required: true }, { key: 'log_date', label: 'Date', type: 'date', required: true, half: true }, { key: 'minutes', label: 'Minutes', type: 'number', min: 0, max: 1440, half: true }, { key: 'distance_km', label: 'Distance (km)', type: 'number', min: 0, step: 0.01, half: true }, { key: 'weight_kg', label: 'Weight (kg)', type: 'number', min: 1, step: 0.1, half: true }, { key: 'notes', label: 'Notes', type: 'textarea' }]}
    row={f => ({ title: f.title, sub: join(full(f.log_date), f.notes), end: join(f.minutes ? dur(f.minutes) : '', f.distance_km ? `${f.distance_km} km` : '', f.weight_kg ? `${f.weight_kg} kg` : '') })} />
}
const LS: [string, string][] = [['active', 'In progress'], ['planned', 'Planned'], ['paused', 'Paused'], ['done', 'Done']]
export function Learning() {
  return <Tracker table="learning_items" title="Career and learning" add="Add item" empty="Add a course, exam, skill or career step." statuses={LS} defaults={() => ({ status: 'active', progress: 0, area: 'Skill' })} sort={by(l => l.updated_at ?? '9')}
    fields={[{ key: 'title', label: 'Title', required: true }, { key: 'area', label: 'Area', type: 'select', required: true, half: true, options: ['Skill', 'Course', 'Exam', 'Language', 'Career'].map(x => [x, x]) }, { key: 'provider', label: 'Where', half: true }, { key: 'status', label: 'Status', type: 'select', options: LS, required: true, half: true }, { key: 'progress', label: 'Progress (%)', type: 'number', min: 0, max: 100, required: true, half: true }, { key: 'target_date', label: 'Target date', type: 'date' }, { key: 'notes', label: 'Notes', type: 'textarea' }]}
    row={l => ({ title: l.title, sub: join(l.area, l.provider, label(LS, l.status), l.target_date && `by ${full(l.target_date)}`), end: `${l.progress}%`, progress: l.progress })} />
}
const TS: [string, string][] = [['wish', 'Bucket list'], ['planned', 'Planned'], ['visited', 'Visited']]
export function Travel() {
  const money = useMoney()
  return <Tracker table="travel_items" title="Travel" add="Add place" empty="Add a place you want to see, or one you remember." statuses={TS} defaults={() => ({ status: 'wish' })} sort={by(t => t.start_date ?? t.created_at)}
    stats={r => TS.map(([k, l]) => [l, r.filter(t => t.status === k).length])}
    fields={[{ key: 'place', label: 'Place', required: true, half: true }, { key: 'country', label: 'Country', half: true }, { key: 'status', label: 'Status', type: 'select', options: TS, required: true, half: true }, { key: 'budget', label: 'Budget', type: 'number', min: 0, step: 'any', half: true }, { key: 'start_date', label: 'From', type: 'date', half: true }, { key: 'end_date', label: 'To', type: 'date', half: true }, { key: 'rating', label: 'Rating', type: 'rating' }, { key: 'notes', label: 'Plans and memories', type: 'textarea' }]}
    row={t => ({ title: join(t.place, t.country), sub: join(label(TS, t.status), t.start_date && full(t.start_date), t.rating && `rated ${t.rating}/5`, t.notes), end: t.budget ? money(t.budget) : undefined })} />
}
