import { useState } from 'react'
import { Check, ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import type { Habit, HabitLog } from '../lib/types'
import { allRows, remove, save, useTable } from '../sync/store'
import { addDays, fmt, monday, stableId, today, weekDays, weekLabel } from '../lib/dates'
import { deleted, Empty, FormDialog, Page } from '../components/ui'

export const isDone = (logs: HabitLog[], h: string, d: string) => logs.some(l => l.habit_id === h && l.log_date === d && l.done)
export async function toggleHabit(habit_id: string, log_date: string) {
  const old = allRows('habit_logs').find(l => l.habit_id === habit_id && l.log_date === log_date)
  if (old) save('habit_logs', { done: old.deleted_at ? true : !old.done, deleted_at: null }, old.id)
  else save('habit_logs', { habit_id, log_date, done: true }, await stableId('habit', habit_id, log_date))
}
export function Habits() {
  const habits = useTable('habits'), logs = useTable('habit_logs')
  const [week, setWeek] = useState(monday(today())), [form, setForm] = useState<Partial<Habit> | null>(null)
  const list = [...habits].sort((a, b) => +a.archived - +b.archived || (a.created_at ?? '9').localeCompare(b.created_at ?? '9'))
  return (
    <Page title="Habits" action={<button className="btn-main" onClick={() => setForm({ target_per_week: 7 })}><Plus size={18} />Add habit</button>}>
      {!habits.length ? <Empty>Add something you want to do regularly, then tick the days.</Empty> : <>
        <div className="mb-4 flex items-center gap-1"><button className="icon-btn" aria-label="Previous week" onClick={() => setWeek(addDays(week, -7))}><ChevronLeft /></button><span className="font-semibold">{weekLabel(week)}</span><button className="icon-btn" aria-label="Next week" onClick={() => setWeek(addDays(week, 7))}><ChevronRight /></button></div>
        <ul className="space-y-5">{list.map(h => {
          const n = weekDays(week).filter(d => isDone(logs, h.id, d)).length
          return <li key={h.id} className={h.archived ? 'opacity-60' : ''}>
            <div className="mb-1.5 flex items-baseline justify-between gap-3"><button className="text-left text-lg font-bold underline-offset-4 hover:underline" onClick={() => setForm(h)}>{h.name}</button><span className={n >= h.target_per_week ? 'font-bold text-accent' : 'text-mute'}>{n} of {h.target_per_week}{h.archived && ', archived'}</span></div>
            <div className="grid grid-cols-7 gap-1.5">{weekDays(week).map(d => { const on = isDone(logs, h.id, d); return <button key={d} aria-pressed={on} aria-label={`${h.name}, ${fmt(d, { weekday: 'long', day: 'numeric', month: 'long' })}`} onClick={() => void toggleHabit(h.id, d)}
              className={`flex h-14 flex-col items-center justify-center rounded-lg text-sm ${on ? 'bg-accent text-bg' : 'bg-soft text-mute'} ${d === today() ? 'ring-2 ring-ink' : ''}`}>{fmt(d, { weekday: 'short' })}{on ? <Check size={18} strokeWidth={3} /> : <span>{fmt(d, { day: 'numeric' })}</span>}</button> })}</div></li>
        })}</ul></>}
      {form && <FormDialog title={form.id ? 'Edit habit' : 'New habit'} initial={form} onClose={() => setForm(null)} onSave={v => { save('habits', v, form.id) }} onDelete={form.id ? () => { remove('habits', form.id!); deleted('Habit', [['habits', form.id!]]) } : undefined}
        fields={[{ key: 'name', label: 'Habit', required: true }, { key: 'target_per_week', label: 'Days per week', type: 'number', min: 1, max: 7, required: true }, { key: 'archived', label: 'Archived (keeps its history)', type: 'check' }]} />}
    </Page>)
}
