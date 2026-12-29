import { useState } from 'react'
import { Plus } from 'lucide-react'
import type { Goal, Milestone } from '../lib/types'
import { remove, save, useTable } from '../sync/store'
import { fmt } from '../lib/dates'
import { Bar, deleted, Empty, FormDialog, Page } from '../components/ui'

export const goalProgress = (ms: Milestone[]) => ms.length ? ms.filter(m => m.completed_at).length / ms.length * 100 : 0
export function Goals() {
  const goals = useTable('goals'), steps = useTable('milestones')
  const [form, setForm] = useState<Partial<Goal> | null>(null), [step, setStep] = useState<Partial<Milestone> | null>(null)
  const order: Record<string, number> = { active: 0, paused: 1, done: 2 }
  return (
    <Page title="Goals" action={<button className="btn-main" onClick={() => setForm({ status: 'active', area: 'Personal' })}><Plus size={18} />Add goal</button>}>
      {!goals.length && <Empty>Add a goal, then break it into milestones you can tick off.</Empty>}
      <ul className="grid gap-4 md:grid-cols-2">{[...goals].sort((a, b) => order[a.status] - order[b.status] || (a.target_date ?? '9').localeCompare(b.target_date ?? '9')).map(g => {
        const ms = steps.filter(m => m.goal_id === g.id).sort((a, b) => (a.due_date ?? '9').localeCompare(b.due_date ?? '9') || (a.created_at ?? '9').localeCompare(b.created_at ?? '9'))
        return <li key={g.id} className={`rounded-xl border border-line p-4 ${g.status === 'active' ? '' : 'opacity-70'}`}>
          <button className="text-left text-lg font-bold underline-offset-4 hover:underline" onClick={() => setForm(g)}>{g.title}</button>
          <p className="mb-2 text-[15px] text-mute">{g.area}{g.status !== 'active' && `, ${g.status}`}{g.target_date && `, by ${fmt(g.target_date, { day: 'numeric', month: 'short', year: 'numeric' })}`}</p>
          {g.description && <p className="mb-2 whitespace-pre-wrap">{g.description}</p>}
          {ms.length > 0 && <Bar value={goalProgress(ms)} />}
          <ul className="mt-2">{ms.map(m => <li key={m.id} className="flex min-h-11 items-center gap-3">
            <input type="checkbox" aria-label={m.title} className="size-5 accent-accent" checked={!!m.completed_at} onChange={() => save('milestones', { completed_at: m.completed_at ? null : new Date().toISOString() }, m.id)} />
            <button className={`flex-1 text-left ${m.completed_at ? 'text-mute line-through' : ''}`} onClick={() => setStep(m)}>{m.title}</button>{m.due_date && <span className="text-sm text-mute">{fmt(m.due_date)}</span>}</li>)}</ul>
          <button className="btn-soft mt-1" onClick={() => setStep({ goal_id: g.id })}><Plus size={16} />Milestone</button>
        </li>
      })}</ul>
      {form && <FormDialog title={form.id ? 'Edit goal' : 'New goal'} initial={form} onClose={() => setForm(null)} onSave={v => { save('goals', v, form.id) }} onDelete={form.id ? () => { remove('goals', form.id!); deleted('Goal', [['goals', form.id!]]) } : undefined}
        fields={[{ key: 'title', label: 'Goal', required: true }, { key: 'area', label: 'Area', type: 'category', half: true }, { key: 'target_date', label: 'Target date', type: 'date', half: true }, { key: 'status', label: 'Status', type: 'select', required: true, options: [['active', 'Active'], ['paused', 'Paused'], ['done', 'Done']] }, { key: 'description', label: 'Why it matters', type: 'textarea' }]} />}
      {step && <FormDialog title={step.id ? 'Edit milestone' : 'New milestone'} initial={step} onClose={() => setStep(null)} onSave={v => { save('milestones', step.id ? v : { ...v, goal_id: step.goal_id, completed_at: null }, step.id) }} onDelete={step.id ? () => { remove('milestones', step.id!); deleted('Milestone', [['milestones', step.id!]]) } : undefined}
        fields={[{ key: 'title', label: 'Milestone', required: true }, { key: 'due_date', label: 'Due date', type: 'date' }]} />}
    </Page>)
}
