import { Link } from 'react-router-dom'
import { Check } from 'lucide-react'
import { save, useTable } from '../sync/store'
import { addDays, clock, dur, fmt, monday, monthOf, today } from '../lib/dates'
import { useMoney } from '../lib/money'
import { Bar, colour, Dot, Scale } from '../components/ui'
import { goalProgress } from './Goals'
import { isDone, toggleHabit } from './Habits'
import { useMood } from './Mood'
import { sum } from './Trackers'

export function Dashboard() {
  const t = today(), week = monday(t), money = useMoney()
  const all = useTable('scheduled_tasks'), habits = useTable('habits').filter(h => !h.archived), logs = useTable('habit_logs'), goals = useTable('goals').filter(g => g.status === 'active'), steps = useTable('milestones')
  const tasks = useTable('tasks'), projects = useTable('projects'), expenses = useTable('expenses'), books = useTable('books'), entries = useTable('journal_entries'), [mood, setMood] = useMood(t)
  const now = all.filter(s => s.start_date === t).sort((a, b) => a.start_minute - b.start_minute)
  const wk = all.filter(s => monday(s.start_date) === week), done = wk.filter(s => s.completed_at)
  const cats = Object.entries(wk.reduce<Record<string, [number, number]>>((a, s) => { const c = (a[s.category] ??= [0, 0]); c[0] += s.duration_minutes; if (s.completed_at) c[1] += s.duration_minutes; return a }, {})).sort((a, b) => b[1][0] - a[1][0])
  const max = Math.max(1, ...cats.map(c => c[1][0]))
  const due = [
    ...tasks.filter(x => x.deadline && !all.some(s => s.task_id === x.id && s.completed_at)).map(x => ({ id: x.id, n: x.name, d: x.deadline!, to: '/planner' })),
    ...steps.filter(x => x.due_date && !x.completed_at).map(x => ({ id: x.id, n: x.title, d: x.due_date!, to: '/goals' })),
    ...projects.filter(x => x.due_date && x.status !== 'done').map(x => ({ id: x.id, n: x.name, d: x.due_date!, to: '/projects' })),
  ].filter(x => x.d <= addDays(t, 14)).sort((a, b) => a.d.localeCompare(b.d)).slice(0, 6)
  const h2 = 'mb-3 text-xl font-bold'
  return (
    <div>
      <header className="bg-soft py-6 md:py-9"><div className="mx-auto flex max-w-5xl px-4 md:px-8 flex-wrap items-end justify-between gap-x-10 gap-y-5">
        <h1 className="text-4xl leading-none font-extrabold tracking-tight md:text-5xl">{fmt(t, { weekday: 'long' })}<br />{fmt(t, { day: 'numeric', month: 'long' })}</h1>
        <dl className="flex gap-8">{([['Done this week', `${done.length} of ${wk.length}`], ['Hours done', `${+(sum(done, s => s.duration_minutes) / 60).toFixed(1)}`], ['Spent this month', money(sum(expenses.filter(e => monthOf(e.spent_on) === monthOf(t)), e => e.amount))]] as const).map(([l, v]) => <div key={l}><dt className="text-sm text-mute">{l}</dt><dd className="text-2xl font-bold">{v}</dd></div>)}</dl>
      </div></header>
      <div className="mx-auto grid max-w-5xl gap-x-12 gap-y-9 px-4 py-7 md:grid-cols-2 md:px-8">
        <section><h2 className={h2}>Today’s plan</h2>
          {now.length ? <ul className="divide-y divide-line border-y border-line">{now.map(s => <li key={s.id} className="flex min-h-13 items-center gap-3">
            <button aria-label={`${s.title} done`} aria-pressed={!!s.completed_at} onClick={() => save('scheduled_tasks', { completed_at: s.completed_at ? null : new Date().toISOString() }, s.id)} className="grid size-11 place-items-center"><span className={`grid size-6 place-items-center rounded-full border-2 ${s.completed_at ? 'border-accent bg-accent text-bg' : 'border-mute'}`}>{s.completed_at && <Check size={15} strokeWidth={3} />}</span></button>
            <span className={`flex-1 font-semibold ${s.completed_at ? 'text-mute line-through' : ''}`}>{s.title}</span><span className="text-[15px] text-mute">{clock(s.start_minute)}, {dur(s.duration_minutes)}</span></li>)}</ul>
            : <p className="text-mute">Nothing planned. <Link className="font-semibold text-ink underline underline-offset-4" to="/planner">Open the planner</Link></p>}</section>
        <section><h2 className={h2}>This week by category</h2>
          {cats.length ? <ul className="space-y-3">{cats.map(([c, [p, d]]) => <li key={c}><p className="mb-1 flex items-center gap-2"><Dot c={c} /><span className="flex-1 font-semibold">{c}</span><span className="text-[15px] text-mute">{dur(d)} done of {dur(p)}</span></p>
            <div className="h-3 overflow-hidden rounded-full" style={{ width: `${p / max * 100}%`, background: `color-mix(in srgb, ${colour(c)} 25%, var(--panel))` }}><div className="h-full" style={{ width: `${d / p * 100}%`, background: colour(c) }} /></div></li>)}</ul> : <p className="text-mute">Your planned and completed hours appear here.</p>}</section>
        <section><h2 className={h2}>Habits today</h2>
          {habits.length ? <div className="flex flex-wrap gap-2">{habits.map(h => <button key={h.id} className="chip" aria-pressed={isDone(logs, h.id, t)} onClick={() => void toggleHabit(h.id, t)}>{isDone(logs, h.id, t) && <Check size={15} />}{h.name}</button>)}</div> : <p className="text-mute"><Link className="font-semibold text-ink underline underline-offset-4" to="/habits">Add a habit</Link></p>}</section>
        <section><h2 className={h2}>How are you?</h2><div className="grid gap-2"><div className="flex items-center gap-3"><span className="w-14">Mood</span><div className="flex-1"><Scale label="Mood" value={mood?.mood ?? 0} onChange={n => void setMood({ mood: n })} /></div></div><div className="flex items-center gap-3"><span className="w-14">Energy</span><div className="flex-1"><Scale label="Energy" value={mood?.energy ?? 0} onChange={n => void setMood({ energy: n })} /></div></div></div></section>
        {goals.length > 0 && <section><h2 className={h2}>Goals</h2><ul className="space-y-3">{goals.slice(0, 5).map(g => { const m = steps.filter(s => s.goal_id === g.id); return <li key={g.id}><p className="mb-1 flex justify-between gap-3"><Link to="/goals" className="font-semibold">{g.title}</Link><span className="text-mute">{m.filter(s => s.completed_at).length}/{m.length}</span></p><Bar value={goalProgress(m)} /></li> })}</ul></section>}
        {due.length > 0 && <section><h2 className={h2}>Coming up</h2><ul className="space-y-1">{due.map(x => <li key={x.id} className="flex min-h-9 items-center justify-between gap-3"><Link to={x.to} className="font-semibold">{x.n}</Link><span className={x.d < t ? 'font-semibold text-danger' : 'text-mute'}>{x.d < t ? 'Overdue, ' : ''}{fmt(x.d)}</span></li>)}</ul></section>}
        {books.some(b => b.status === 'reading') && <section><h2 className={h2}>Reading</h2><ul className="space-y-3">{books.filter(b => b.status === 'reading').map(b => <li key={b.id}><p className="mb-1 font-semibold">{b.title}</p>{b.total_pages && <Bar value={b.current_page / b.total_pages * 100} />}</li>)}</ul></section>}
        <section><h2 className={h2}>Journal</h2><p className="text-mute">{entries.some(e => e.entry_date === t) ? 'You’ve written today.' : 'Nothing written today.'} <Link className="font-semibold text-ink underline underline-offset-4" to="/journal">Open the journal</Link></p></section>
      </div>
    </div>)
}
