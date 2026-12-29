import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as PE } from 'react'
import { Check, ChevronLeft, ChevronRight, Copy, ListTodo, Plus, X } from 'lucide-react'
import type { Scheduled, Task } from '../lib/types'
import { getRow, remove, save, useTable } from '../sync/store'
import { addDays, clock, dur, fmt, monday, nowMin, today, toMin, weekDays, weekLabel } from '../lib/dates'
import { colour, deleted, Dialog, Dot, FormDialog, toast } from '../components/ui'
import { Library } from '../components/Library'

const HOUR = 60, SNAP = 15 // 60px per hour: one pixel is one minute
const DAY = 1440
type Item =
  | { kind: 'task'; task: Task }
  | { kind: 'move'; s: Scheduled; grab: number }
  | { kind: 'resize'; s: Scheduled }
interface Drag { item: Item; x: number; y: number; date?: string; start: number; len: number }

function useMedia(q: string) {
  const [m, set] = useState(() => matchMedia(q).matches)
  useEffect(() => { const x = matchMedia(q), f = () => set(x.matches); x.addEventListener('change', f); return () => x.removeEventListener('change', f) }, [q])
  return m
}

const copyOf = (t: Task, start_date: string, start_minute: number, duration_minutes = t.duration_minutes): Partial<Scheduled> => ({
  task_id: t.id, title: t.name, category: t.category, priority: t.priority, start_date,
  start_minute: Math.min(start_minute, DAY - 5), duration_minutes, notes: '', completed_at: null,
})

export function Planner() {
  const wide = useMedia('(min-width: 1100px)'), desktop = useMedia('(min-width: 768px)')
  const [date, setDate] = useState(today)
  const [mode, setMode] = useState<'week' | 'day'>('week')
  const [sheet, setSheet] = useState(false)
  const [edit, setEdit] = useState<Scheduled | null>(null)
  const [plan, setPlan] = useState<{ task: Task; days?: string[]; at?: number } | null>(null)
  const [slot, setSlot] = useState<{ date: string; at: number } | null>(null)
  const [drag, setDrag] = useState<Drag | null>(null)
  const scheduled = useTable('scheduled_tasks')
  const week = monday(date), days = weekDays(week)
  const shown = wide && mode === 'week' ? days : [date]
  const scroller = useRef<HTMLDivElement>(null), root = useRef<HTMLDivElement>(null)
  const active = useRef<Drag | null>(null), justDragged = useRef(false)
  const [now, setNow] = useState(nowMin)
  useEffect(() => { const t = setInterval(() => setNow(nowMin()), 30000); return () => clearInterval(t) }, [])
  useLayoutEffect(() => { scroller.current?.scrollTo({ top: Math.max(0, Math.min(nowMin(), 1080) - 120) }) }, [])
  // Once a block has been picked up, the page must not scroll under the finger.
  useEffect(() => {
    const el = root.current!, stop = (e: TouchEvent) => { if (active.current && e.cancelable) e.preventDefault() }
    el.addEventListener('touchmove', stop, { passive: false })
    return () => el.removeEventListener('touchmove', stop)
  }, [])

  /** Mouse: drag straight away. Touch: press and hold, so a normal swipe still scrolls. */
  const grab = (e: PE, item: Item) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest('button:not([data-block])') || active.current) return
    const { clientX: sx, clientY: sy, pointerId, pointerType } = e
    let x = sx, y = sy, on = false, frame = 0, hover: { d: string; t: number } | null = null
    let hold: ReturnType<typeof setTimeout> | undefined
    const len = item.kind === 'task' ? item.task.duration_minutes : item.s.duration_minutes
    const start = () => {
      on = true
      if (pointerType !== 'mouse') navigator.vibrate?.(15)
      if (item.kind === 'task') setSheet(false)
      active.current = { item, x, y, start: 0, len }
      tick()
    }
    const place = () => {
      const under = document.elementsFromPoint(x, y)
      const tab = under.map(n => n.closest<HTMLElement>('[data-day-tab]')).find(Boolean)
      if (tab && item.kind !== 'resize') {
        const d = tab.dataset.dayTab!
        if (hover?.d !== d) hover = { d, t: performance.now() }
        else if (performance.now() - hover.t > 350) setDate(d)
      } else hover = null
      const sc = scroller.current!.getBoundingClientRect()
      const col = y > sc.top && y < sc.bottom ? under.map(n => n.closest<HTMLElement>('[data-date]')).find(Boolean) : undefined
      let next: Drag = { item, x, y, start: 0, len }
      if (item.kind === 'resize') {
        const own = scroller.current!.querySelector<HTMLElement>(`[data-date="${item.s.start_date}"]`)
        if (own) {
          const end = Math.round((y - own.getBoundingClientRect().top) / SNAP) * SNAP
          next = { ...next, date: item.s.start_date, start: item.s.start_minute, len: Math.max(SNAP, Math.min(end, DAY) - item.s.start_minute) }
        }
      } else if (col) {
        const off = item.kind === 'move' ? item.grab : 12
        const at = Math.round((y - off - col.getBoundingClientRect().top) / SNAP) * SNAP
        next = { ...next, date: col.dataset.date, start: Math.max(0, Math.min(at, DAY - Math.min(len, DAY))) }
      }
      active.current = next
      setDrag(next)
    }
    const tick = () => {
      const el = scroller.current
      if (el) {
        const r = el.getBoundingClientRect()
        if (x > r.left && x < r.right) {
          if (y > r.top - 10 && y < r.top + 60) el.scrollTop -= 9
          else if (y > r.bottom - 60 && y < r.bottom + 10) el.scrollTop += 9
        }
      }
      place()
      frame = requestAnimationFrame(tick)
    }
    const end = (drop: boolean) => {
      clearTimeout(hold); cancelAnimationFrame(frame)
      for (const [n, f] of evs) window.removeEventListener(n, f as EventListener)
      const d = active.current
      active.current = null; setDrag(null)
      if (!on) return
      justDragged.current = true
      setTimeout(() => { justDragged.current = false }, 50)
      if (!drop || !d?.date) return
      if (item.kind === 'task') save('scheduled_tasks', copyOf(item.task, d.date, d.start))
      else if (item.kind === 'resize') { if (d.len !== item.s.duration_minutes) save('scheduled_tasks', { duration_minutes: d.len }, item.s.id) }
      else if (d.date !== item.s.start_date || d.start !== item.s.start_minute) save('scheduled_tasks', { start_date: d.date, start_minute: d.start }, item.s.id)
    }
    const move = (m: PointerEvent) => {
      if (m.pointerId !== pointerId) return
      x = m.clientX; y = m.clientY
      if (on) return
      const far = Math.hypot(x - sx, y - sy)
      if (pointerType === 'mouse' ? far > 4 : item.kind === 'resize' && far > 3) start()
      else if (pointerType !== 'mouse' && far > 9) end(false)
    }
    const up = (m: PointerEvent) => { if (m.pointerId === pointerId) { if (on) { x = m.clientX; y = m.clientY; place() } end(true) } }
    const cancel = (m: PointerEvent) => { if (m.pointerId === pointerId) end(false) }
    const key = (k: KeyboardEvent) => { if (k.key === 'Escape') end(false) }
    const evs = [['pointermove', move], ['pointerup', up], ['pointercancel', cancel], ['keydown', key]] as const
    for (const [n, f] of evs) window.addEventListener(n, f as EventListener)
    if (pointerType !== 'mouse') hold = setTimeout(start, 320)
  }

  const step = shown.length > 1 ? 7 : 1
  const total = (d: string) => scheduled.filter(s => s.start_date === d).reduce((a, s) => a + s.duration_minutes, 0)

  return (
    <div ref={root} className="flex h-full">
      <aside aria-label="Weekly task library" className={desktop ? 'w-72 shrink-0 border-r border-line bg-soft'
        : `fixed inset-x-0 bottom-0 z-30 h-[72dvh] rounded-t-2xl bg-soft pb-[env(safe-area-inset-bottom)] shadow-[0_-8px_40px_rgb(20_5_16/.35)] transition-transform ${sheet ? '' : 'pointer-events-none translate-y-[110%]'}`}
        inert={!desktop && !sheet && !drag}>
        {!desktop && <button className="icon-btn absolute -top-12 right-3 rounded-full bg-panel shadow" aria-label="Close task list" onClick={() => setSheet(false)}><X size={20} /></button>}
        <Library week={week} onGrab={(e, task) => grab(e, { kind: 'task', task })} onSchedule={task => { setSheet(false); setPlan({ task }) }} />
      </aside>

      <section className="flex min-w-0 flex-1 flex-col">
        <header className="flex flex-wrap items-center gap-x-1 gap-y-1 px-2 pt-2 md:px-4">
          <button className="icon-btn" aria-label={step === 7 ? 'Previous week' : 'Previous day'} onClick={() => setDate(addDays(date, -step))}><ChevronLeft /></button>
          <button className="icon-btn" aria-label={step === 7 ? 'Next week' : 'Next day'} onClick={() => setDate(addDays(date, step))}><ChevronRight /></button>
          <h1 className="min-w-0 flex-1 truncate text-lg font-bold md:text-xl">{shown.length > 1 ? weekLabel(week) : fmt(date, { weekday: 'long', day: 'numeric', month: 'long' })}</h1>
          {date !== today() && <button className="chip" onClick={() => setDate(today())}>Today</button>}
          {wide && <button className="chip" onClick={() => setMode(mode === 'week' ? 'day' : 'week')}>{mode === 'week' ? 'Day view' : 'Week view'}</button>}
        </header>
        <div className="flex border-b border-line pt-1.5">
          {shown.length > 1 && <span className="w-12 shrink-0" />}
          {days.map(d => (
            <button key={d} data-day-tab={d} aria-current={d === date && shown.length === 1 ? 'date' : undefined} onClick={() => { setDate(d); if (wide && mode === 'week') setMode('day') }}
              className={`min-w-0 flex-1 border-b-3 px-0.5 pb-1.5 text-center ${d === date && shown.length === 1 ? 'border-accent' : 'border-transparent'}`}>
              <span className="block text-[13px] text-mute">{fmt(d, { weekday: 'short' })}</span>
              <span className={`inline-block min-w-8 rounded-full px-1.5 text-lg leading-7 font-bold ${d === today() ? 'bg-accent text-bg' : ''}`}>{fmt(d, { day: 'numeric' })}</span>
              <span className="block h-5 truncate text-[13px] text-mute">{total(d) ? `${+(total(d) / 60).toFixed(1)} h` : ''}</span>
            </button>))}
        </div>
        <div ref={scroller} data-scroller className="min-h-0 flex-1 overflow-y-auto [scrollbar-width:none]">
          <div className="relative flex" style={{ height: DAY * HOUR / 60 + 24 }}>
            <div className="w-12 shrink-0 text-right text-[13px] text-mute" aria-hidden>
              {Array.from({ length: 25 }, (_, h) => <span key={h} className="absolute left-0 w-10 -translate-y-1/2" style={{ top: h * HOUR + (h === 0 ? 8 : 0) }}>{clock(h * 60).replace('00:00', h ? '24:00' : '00:00')}</span>)}
            </div>
            {shown.map(d => (
              <Column key={d} date={d} items={scheduled.filter(s => s.start_date === d)} drag={drag} now={d === today() ? now : null} compact={shown.length > 1}
                onSlot={at => { if (!justDragged.current) setSlot({ date: d, at }) }}
                onOpen={s => { if (!justDragged.current) setEdit(s) }} onGrab={grab} />))}
          </div>
        </div>
      </section>

      {!desktop && !sheet && <button className="btn-main fixed right-4 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-20 !min-h-13 !rounded-full !px-5 shadow-lg" onClick={() => setSheet(true)}><ListTodo size={20} />Tasks</button>}
      {drag && drag.item.kind !== 'resize' && <div className="pointer-events-none fixed z-50 rounded-lg bg-ink px-3 py-1.5 font-semibold text-bg shadow-xl" style={{ left: drag.x + 14, top: drag.y - 44 }}>
        {drag.item.kind === 'task' ? drag.item.task.name : drag.item.s.title}{drag.date && `, ${fmt(drag.date, { weekday: 'short' })} ${clock(drag.start)}`}</div>}
      {edit && <Edit s={edit} week={week} onClose={() => setEdit(null)} />}
      {plan && <PlanDialog {...plan} week={week} date={date} onClose={() => setPlan(null)} />}
      {slot && <SlotDialog {...slot} week={week} onClose={() => setSlot(null)} />}
    </div>
  )
}

/** Side-by-side lanes for blocks that overlap. */
function lanes(items: Scheduled[]) {
  const out = new Map<string, { lane: number; of: number }>()
  let group: Scheduled[] = [], ends: number[] = [], until = -1
  const flush = () => { for (const s of group) out.get(s.id)!.of = ends.length; group = []; ends = [] }
  for (const s of [...items].sort((a, b) => a.start_minute - b.start_minute || b.duration_minutes - a.duration_minutes || a.id.localeCompare(b.id))) {
    if (s.start_minute >= until) flush()
    const end = s.start_minute + Math.max(s.duration_minutes, 24)
    let lane = ends.findIndex(e => e <= s.start_minute)
    if (lane < 0) lane = ends.length
    ends[lane] = end
    until = Math.max(until, end)
    group.push(s); out.set(s.id, { lane, of: 1 })
  }
  flush()
  return out
}

function Column({ date, items, drag, now, compact, onSlot, onOpen, onGrab }: {
  date: string; items: Scheduled[]; drag: Drag | null; now: number | null; compact: boolean
  onSlot(at: number): void; onOpen(s: Scheduled): void; onGrab(e: PE, i: Item): void
}) {
  const pos = lanes(items)
  const moving = drag && drag.item.kind !== 'task' ? drag.item.s.id : null
  return (
    <div data-date={date} role="group" aria-label={fmt(date, { weekday: 'long', day: 'numeric', month: 'long' })} className="hours relative min-w-0 flex-1 border-l border-line" style={{ height: DAY }}
      onClick={e => { if (e.target === e.currentTarget) onSlot(Math.floor((e.clientY - e.currentTarget.getBoundingClientRect().top) / 30) * 30) }}>
      {items.map(s => {
        const p = pos.get(s.id)!, len = Math.min(s.duration_minutes, DAY - s.start_minute), h = Math.max(len, 24)
        return (
          <div key={s.id} data-scheduled={s.title} data-start={s.start_minute} data-len={s.duration_minutes} data-done={!!s.completed_at}
            onContextMenu={e => e.preventDefault()} onPointerDown={e => { if (!(e.target as HTMLElement).dataset.resize) onGrab(e, { kind: 'move', s, grab: e.clientY - e.currentTarget.getBoundingClientRect().top }) }}
            className={`tile drag-src absolute cursor-grab overflow-hidden rounded-lg ${s.completed_at ? 'done' : ''} ${moving === s.id ? 'opacity-40' : ''}`}
            style={{ '--c': colour(s.category), top: s.start_minute, height: h - 1, left: `calc(${p.lane / p.of * 100}% + 2px)`, width: `calc(${100 / p.of}% - 4px)` } as React.CSSProperties}>
            <button data-block className="absolute inset-0 flex flex-col items-stretch justify-start px-2 pt-0.5 text-left text-[14px] leading-[1.25]" style={{ paddingRight: compact ? 28 : 40 }} onClick={() => onOpen(s)}
              aria-label={`${s.title}, ${clock(s.start_minute)}, ${dur(s.duration_minutes)}${s.completed_at ? ', done' : ''}. Edit`}>
              <span className={`block font-semibold ${h < 44 ? 'truncate' : ''} ${s.completed_at ? 'line-through' : ''}`}>{s.title}</span>
              {h >= 44 && <span className="block truncate text-[13px] opacity-80">{clock(s.start_minute)}–{clock(s.start_minute + len)}</span>}
              {h >= 78 && s.notes && <span className="block truncate text-[13px] opacity-80">{s.notes}</span>}
            </button>
            <button aria-label={s.completed_at ? `Mark ${s.title} not done` : `Mark ${s.title} done`} aria-pressed={!!s.completed_at}
              onClick={() => save('scheduled_tasks', { completed_at: s.completed_at ? null : new Date().toISOString() }, s.id)}
              className={`absolute top-0 right-0 grid place-items-center ${h < 40 ? 'size-[23px]' : compact ? 'size-7' : 'size-10'}`}>
              <span className={`grid size-[18px] place-items-center rounded-full border-2 border-current ${s.completed_at ? 'bg-current' : ''}`}>{s.completed_at && <Check size={12} strokeWidth={4} className="text-panel" />}</span></button>
            <span data-resize="1" aria-hidden className="absolute inset-x-0 bottom-0 h-2 cursor-ns-resize touch-none max-md:h-3.5" onPointerDown={e => { e.stopPropagation(); onGrab(e, { kind: 'resize', s }) }}>
              <span className="pointer-events-none mx-auto mt-0.5 block h-0.5 w-5 rounded bg-current opacity-40 max-md:mt-1.5" /></span>
          </div>)
      })}
      {drag?.date === date && <div className="pointer-events-none absolute inset-x-0.5 z-10 rounded-lg border-2 border-dashed border-accent bg-accent/15 px-1.5 text-[13px] font-bold" style={{ top: drag.start, height: Math.min(drag.len, DAY - drag.start) }}>{clock(drag.start)}–{clock(Math.min(DAY, drag.start + drag.len))}</div>}
      {now != null && <div aria-hidden className="pointer-events-none absolute inset-x-0 z-10 border-t-2 border-accent" style={{ top: now }}><span className="absolute -top-[5px] -left-1 size-2 rounded-full bg-accent" /></div>}
    </div>)
}

const TIMES = 'Times run from 00:00 to 23:55.'
function Edit({ s, week, onClose }: { s: Scheduled; week: string; onClose(): void }) {
  const live = getRow('scheduled_tasks', s.id) ?? s
  const [dup, setDup] = useState(false)
  if (dup) return <DaysDialog title={`Duplicate ${s.title}`} week={week} initial={{ days: [], at: live.start_minute, len: live.duration_minutes }} onClose={onClose}
    onSave={(days, at, len) => { for (const d of days) save('scheduled_tasks', { task_id: live.task_id, title: live.title, category: live.category, priority: live.priority, notes: live.notes, start_date: d, start_minute: at, duration_minutes: len, completed_at: null }) }} />
  return (
    <FormDialog title="Scheduled task" initial={{ ...live, time: clock(live.start_minute), done: !!live.completed_at }} onClose={onClose}
      fields={[
        { key: 'title', label: 'Title', required: true }, { key: 'start_date', label: 'Date', type: 'date', required: true, half: true },
        { key: 'time', label: 'Start time', type: 'time', required: true, half: true }, { key: 'duration_minutes', label: 'Duration (minutes)', type: 'number', required: true, min: 5, max: 1440, step: 5, half: true },
        { key: 'category', label: 'Category', type: 'category', half: true }, { key: 'notes', label: 'Notes for this copy', type: 'textarea' }, { key: 'done', label: 'Done', type: 'check' },
      ]}
      extra={<button type="button" className="btn-soft w-full" onClick={() => setDup(true)}><Copy size={17} />Duplicate to other days</button>}
      onDelete={() => { remove('scheduled_tasks', s.id); deleted('Scheduled copy', [['scheduled_tasks', s.id]]) }}
      onSave={({ time, done, ...v }) => {
        if (time != null) v.start_minute = toMin(time)
        if (done != null) v.completed_at = done ? new Date().toISOString() : null
        if (Object.keys(v).length) save('scheduled_tasks', v, s.id)
      }} />)
}

function DaysDialog({ title, week, initial, onSave, onClose }: { title: string; week: string; initial: { days: string[]; at: number; len: number }; onSave(days: string[], at: number, len: number): void; onClose(): void }) {
  const [w, setW] = useState(week), [days, setDays] = useState(initial.days), [time, setTime] = useState(clock(initial.at)), [len, setLen] = useState(String(initial.len))
  const ok = days.length > 0 && !!time && +len >= 5 && +len <= 1440
  return (
    <Dialog title={title} onClose={onClose}>
      <form onSubmit={e => { e.preventDefault(); if (!ok) return; onSave(days, toMin(time), Math.round(+len)); toast(`Added to ${days.length} ${days.length === 1 ? 'day' : 'days'}`); onClose() }}>
        <div className="flex items-center justify-between"><button type="button" className="icon-btn" aria-label="Previous week" onClick={() => setW(addDays(w, -7))}><ChevronLeft /></button>
          <span className="font-semibold">{weekLabel(w)}</span><button type="button" className="icon-btn" aria-label="Next week" onClick={() => setW(addDays(w, 7))}><ChevronRight /></button></div>
        <div role="group" aria-label="Days" className="my-2 grid grid-cols-7 gap-1">
          {weekDays(w).map(d => <button type="button" key={d} data-pick={d} aria-pressed={days.includes(d)} onClick={() => setDays(days.includes(d) ? days.filter(x => x !== d) : [...days, d])}
            className={`rounded-lg border py-1.5 text-center ${days.includes(d) ? 'border-ink bg-ink text-bg' : 'border-line'}`}><span className="block text-[13px]">{fmt(d, { weekday: 'short' })}</span><span className="block text-lg font-bold">{fmt(d, { day: 'numeric' })}</span></button>)}
        </div>
        <div className="my-3 grid grid-cols-2 gap-3">
          <label className="text-sm font-medium text-mute">Start time<input className="field mt-1" type="time" required value={time} onChange={e => setTime(e.target.value)} /></label>
          <label className="text-sm font-medium text-mute">Duration (minutes)<input className="field mt-1" type="number" min={5} max={1440} step={5} required value={len} onChange={e => setLen(e.target.value)} /></label></div>
        <p className="mb-3 text-sm text-mute">Each day gets its own copy with its own notes and completion. {!time && TIMES}</p>
        <button className="btn-main w-full" disabled={!ok}>{days.length > 1 ? `Add ${days.length} copies` : 'Add to timeline'}</button>
      </form>
    </Dialog>)
}

function PlanDialog({ task, days, at, week, date, onClose }: { task: Task; days?: string[]; at?: number; week: string; date: string; onClose(): void }) {
  return <DaysDialog title={`Schedule ${task.name}`} week={week} initial={{ days: days ?? [date], at: at ?? 540, len: task.duration_minutes }} onClose={onClose}
    onSave={(ds, m, len) => { for (const d of ds) save('scheduled_tasks', copyOf(task, d, m, len)) }} />
}

function SlotDialog({ date, at, week, onClose }: { date: string; at: number; week: string; onClose(): void }) {
  const tasks = useTable('tasks').filter(t => t.task_type === 'backlog' || t.week_start === week)
  const [own, setOwn] = useState(false)
  if (own) return <FormDialog title={`${fmt(date, { weekday: 'long' })}, ${clock(at)}`} initial={{ duration_minutes: 30, category: 'Personal' }} onClose={onClose} submit="Add to timeline"
    fields={[{ key: 'title', label: 'What is it?', required: true }, { key: 'duration_minutes', label: 'Duration (minutes)', type: 'number', required: true, min: 5, max: 1440, step: 5, half: true }, { key: 'category', label: 'Category', type: 'category', half: true }, { key: 'notes', label: 'Notes', type: 'textarea' }]}
    onSave={v => save('scheduled_tasks', { ...v, task_id: null, priority: 'medium', start_date: date, start_minute: at, completed_at: null })} />
  return (
    <Dialog title={`${fmt(date, { weekday: 'long' })}, ${clock(at)}`} onClose={onClose}>
      <ul className="space-y-1.5">{tasks.map(t => <li key={t.id}><button className="flex min-h-12 w-full items-center gap-2.5 rounded-lg bg-soft px-3 text-left" onClick={() => { save('scheduled_tasks', copyOf(t, date, at)); onClose() }}><Dot c={t.category} /><span className="flex-1 font-semibold">{t.name}</span><span className="text-sm text-mute">{dur(t.duration_minutes)}</span></button></li>)}</ul>
      <button className="btn-line mt-3 w-full" onClick={() => setOwn(true)}><Plus size={17} />Something else</button>
    </Dialog>)
}
