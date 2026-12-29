import { useState } from 'react'
import { CalendarPlus, Copy, Ellipsis, Flag, GripVertical, History, Plus } from 'lucide-react'
import type { Task, TaskType } from '../lib/types'
import { getRow, remove, save, useTable } from '../sync/store'
import { addDays, dur, fmt, stableId, weekLabel } from '../lib/dates'
import { Dialog, deleted, Dot, FormDialog, toast, type Field } from './ui'
import { useAuth } from '../lib/auth'

const definition = (t: Task) => ({ name: t.name, category: t.category, duration_minutes: t.duration_minutes, description: t.description, priority: t.priority, project_id: t.project_id })
const TYPES: [TaskType, string][] = [['recurring', 'Recurring'], ['one_time', 'One-time'], ['backlog', 'Backlog']]

export function taskFields(projects: { id: string; name: string }[]): Field[] {
  return [
    { key: 'name', label: 'Task name', required: true },
    { key: 'category', label: 'Category', type: 'category', half: true },
    { key: 'duration_minutes', label: 'Duration (minutes)', type: 'number', required: true, min: 5, max: 1440, step: 5, half: true },
    { key: 'priority', label: 'Priority', type: 'select', required: true, options: [['high', 'High'], ['medium', 'Medium'], ['low', 'Low']], half: true },
    { key: 'deadline', label: 'Deadline (optional)', type: 'date', half: true },
    { key: 'task_type', label: 'Type', type: 'select', required: true, options: TYPES, hint: 'Recurring tasks are pre-selected when you copy to a new week. Backlog tasks belong to no week. Nothing is scheduled for you.' },
    ...(projects.length ? [{ key: 'project_id', label: 'Project (optional)', type: 'select', options: projects.map(p => [p.id, p.name]) } as Field] : []),
    { key: 'description', label: 'Description (optional)', type: 'textarea' },
  ]
}

export function Library({ week, onGrab, onSchedule }: { week: string; onGrab(e: React.PointerEvent, t: Task): void; onSchedule(t: Task): void }) {
  const { user } = useAuth()
  const tasks = useTable('tasks'), scheduled = useTable('scheduled_tasks'), projects = useTable('projects'), weeks = useTable('weeks')
  const [tab, setTab] = useState<'week' | 'backlog'>('week')
  const [form, setForm] = useState<Partial<Task> | null>(null)
  const [menu, setMenu] = useState<Task | null>(null)
  const [reuse, setReuse] = useState(false)

  const mine = tasks.filter(t => t.task_type !== 'backlog' && t.week_start === week)
  const backlog = tasks.filter(t => t.task_type === 'backlog')
  const hasPast = tasks.some(t => t.week_start && t.week_start !== week)
  const info = weeks.find(w => w.week_start === week)

  const startWeek = async (patch: { focus?: string } = {}) => {
    const id = info?.id ?? await stableId('week', user!.id, week)
    if (!info || patch.focus != null) save('weeks', { ...(getRow('weeks', id) ? {} : { week_start: week }), ...patch }, id)
  }
  const store = (v: Record<string, any>) => {
    const type = v.task_type ?? form!.task_type
    const patch: Record<string, any> = { ...v }
    if (v.task_type || !form!.id) patch.week_start = type === 'backlog' ? null : form!.week_start ?? week
    save('tasks', patch, form!.id)
    if (type !== 'backlog') void startWeek()
    setTab(type === 'backlog' ? 'backlog' : 'week')
  }
  const blank = () => setForm({ duration_minutes: 30, category: 'Personal', priority: 'medium', task_type: tab === 'backlog' ? 'backlog' : 'recurring' })

  const item = (t: Task) => {
    const copies = scheduled.filter(s => s.task_id === t.id)
    const done = copies.filter(s => s.completed_at).length
    return (
      <li key={t.id} data-task={t.name} onPointerDown={e => onGrab(e, t)} onContextMenu={e => e.preventDefault()}
        className="drag-src flex cursor-grab items-center gap-1.5 rounded-lg border border-line bg-panel py-2 pr-1 pl-1.5">
        <GripVertical size={16} className="shrink-0 text-mute" />
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 font-semibold"><Dot c={t.category} /><span className="truncate">{t.name}</span>{t.priority === 'high' && <Flag size={14} className="shrink-0 fill-accent text-accent" aria-label="High priority" />}</p>
          <p className="text-sm text-mute">{dur(t.duration_minutes)}{t.deadline && `, due ${fmt(t.deadline)}`}{copies.length > 0 && <span>, {done}/{copies.length} done</span>}</p>
        </div>
        <button className="icon-btn" aria-label={`Schedule ${t.name}`} onClick={() => onSchedule(t)}><CalendarPlus size={18} /></button>
        <button className="icon-btn !w-7 max-md:!w-10" aria-label={`Options for ${t.name}`} onClick={() => setMenu(t)}><Ellipsis size={18} /></button>
      </li>)
  }
  const group = (label: string, list: Task[]) => list.length > 0 && <section key={label}><h3 className="mb-1.5 text-sm font-semibold text-mute">{label}</h3><ul className="space-y-1.5">{list.map(item)}</ul></section>
  const act = (f: () => void) => () => { f(); setMenu(null) }

  return (
    <div className="flex h-full flex-col">
      <div className="space-y-2.5 px-3 pt-3 pb-2">
        <div className="flex items-center justify-between"><h2 className="text-lg font-bold">Weekly tasks</h2>
          <button className="btn-main !min-h-9 !px-3 max-md:!min-h-11" onClick={blank}><Plus size={17} />Task</button></div>
        <div role="tablist" className="flex gap-1.5">
          <button role="tab" className="chip" aria-selected={tab === 'week'} onClick={() => setTab('week')}>This week {mine.length || ''}</button>
          <button role="tab" className="chip" aria-selected={tab === 'backlog'} onClick={() => setTab('backlog')}>Backlog {backlog.length || ''}</button>
        </div>
        {tab === 'week' && <Focus key={week + (info?.focus ?? '')} value={info?.focus ?? ''} onSave={focus => startWeek({ focus })} />}
      </div>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-3 pb-4">
        {tab === 'backlog' ? (backlog.length ? group('Someday, no week', backlog) : <p className="py-6 text-mute">Park ideas here that don’t belong to a week yet.</p>)
          : mine.length ? <>{group('Recurring', mine.filter(t => t.task_type === 'recurring'))}{group('One-time', mine.filter(t => t.task_type === 'one_time'))}</>
          : <p className="py-4 text-mute">No tasks for {weekLabel(week)} yet. Add the activities you expect to do{hasPast ? ', or bring some over from an earlier week' : ''}, then drag them onto the timeline.</p>}
        {tab === 'week' && hasPast && <button className="btn-line w-full" onClick={() => setReuse(true)}><History size={17} />Copy from an earlier week</button>}
      </div>

      {form && <FormDialog title={form.id ? 'Edit library task' : 'New task'} fields={taskFields(projects)} initial={form} onSave={store} onClose={() => setForm(null)} submit={form.id ? 'Save' : 'Add to library'}
        extra={form.id && <p className="text-sm text-mute">Copies already on the timeline keep their own details.</p>} />}
      {menu && <Dialog title={menu.name} onClose={() => setMenu(null)}>
        {menu.description && <p className="pb-3 whitespace-pre-wrap text-mute">{menu.description}</p>}
        <div className="grid gap-2 pb-2 [&_button]:justify-start">
          <button className="btn-soft" onClick={act(() => onSchedule(menu))}><CalendarPlus size={18} />Schedule on one or more days</button>
          <button className="btn-soft" onClick={act(() => setForm(menu))}>Edit</button>
          <button className="btn-soft" onClick={act(() => { save('tasks', { ...definition(menu), name: `${menu.name} copy`, deadline: menu.deadline, task_type: menu.task_type, week_start: menu.week_start }); toast('Task duplicated') })}><Copy size={18} />Duplicate in library</button>
          {menu.task_type === 'backlog'
            ? <button className="btn-soft" onClick={act(() => { save('tasks', { task_type: 'one_time', week_start: week }, menu.id); void startWeek(); setTab('week') })}>Move to this week</button>
            : <button className="btn-soft" onClick={act(() => save('tasks', { task_type: 'backlog', week_start: null }, menu.id))}>Move to backlog</button>}
          <button className="btn-soft text-danger" onClick={act(() => { remove('tasks', menu.id); deleted('Library task', [['tasks', menu.id]]) })}>Delete from library</button>
          <p className="text-sm text-mute">Deleting a library task leaves its scheduled copies and history in place.</p>
        </div></Dialog>}
      {reuse && <Reuse week={week} tasks={tasks} existing={mine} onClose={() => setReuse(false)} onCopy={list => {
        // New records, so changing this week's list never changes an earlier week.
        for (const t of list) save('tasks', { ...definition(t), deadline: null, task_type: t.task_type, week_start: week })
        void startWeek(); toast(`${list.length} ${list.length === 1 ? 'task' : 'tasks'} copied to this week`)
      }} />}
    </div>
  )
}

function Focus({ value, onSave }: { value: string; onSave(s: string): void }) {
  const [v, set] = useState(value)
  return <input aria-label="Focus for the week" placeholder="Focus for the week (optional)" className="field !min-h-10 !text-[15px] max-md:!min-h-11 max-md:!text-base" value={v} onChange={e => set(e.target.value)}
    onBlur={() => v !== value && onSave(v)} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }} />
}

function Reuse({ week, tasks, existing, onCopy, onClose }: { week: string; tasks: Task[]; existing: Task[]; onCopy(t: Task[]): void; onClose(): void }) {
  const weeks = [...new Set(tasks.map(t => t.week_start).filter((w): w is string => !!w && w !== week))].sort().reverse()
  const first = weeks.includes(addDays(week, -7)) ? addDays(week, -7) : weeks.find(w => w < week) ?? weeks[0]
  const here = new Set(existing.map(t => t.name.toLowerCase()))
  const preset = (w: string) => new Set(tasks.filter(t => t.week_start === w && t.task_type === 'recurring' && !here.has(t.name.toLowerCase())).map(t => t.id))
  const [from, setFrom] = useState(first)
  const [picked, setPicked] = useState(() => preset(first))
  const list = tasks.filter(t => t.week_start === from)
  return (
    <Dialog title="Copy from an earlier week" onClose={onClose}>
      <label className="text-sm font-medium text-mute">Week
        <select className="field mt-1" value={from} onChange={e => { setFrom(e.target.value); setPicked(preset(e.target.value)) }}>
          {weeks.map(w => <option key={w} value={w}>{weekLabel(w)}{w === addDays(week, -7) ? ' (previous week)' : ''}</option>)}
        </select></label>
      <div className="mt-3 flex gap-2"><button className="chip" onClick={() => setPicked(new Set(list.map(t => t.id)))}>Select all</button><button className="chip" onClick={() => setPicked(new Set())}>Clear</button></div>
      <ul className="my-2">{list.map(t => (
        <li key={t.id}><label className="flex min-h-11 items-center gap-3">
          <input type="checkbox" className="size-5 accent-accent" checked={picked.has(t.id)} onChange={() => { const n = new Set(picked); n.has(t.id) ? n.delete(t.id) : n.add(t.id); setPicked(n) }} />
          <Dot c={t.category} /><span className="flex-1">{t.name}{here.has(t.name.toLowerCase()) && <span className="text-mute"> (already in this week)</span>}</span><span className="text-sm text-mute">{dur(t.duration_minutes)}</span></label></li>))}</ul>
      <p className="mb-3 text-sm text-mute">Only the task definitions are copied. The earlier week’s schedule and completion records stay as they are.</p>
      <button className="btn-main w-full" disabled={!picked.size} onClick={() => { onCopy(list.filter(t => picked.has(t.id))); onClose() }}>Copy {picked.size} {picked.size === 1 ? 'task' : 'tasks'}</button>
    </Dialog>)
}
