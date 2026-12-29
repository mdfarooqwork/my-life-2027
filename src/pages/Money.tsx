import { useState } from 'react'
import { PiggyBank, Plus } from 'lucide-react'
import type { SavingsGoal } from '../lib/types'
import { getRow, remove, save, useTable } from '../sync/store'
import { fmt, monthOf, today } from '../lib/dates'
import { useMoney } from '../lib/money'
import { Bar, deleted, FormDialog } from '../components/ui'
import { sum, Tracker } from './Trackers'

export function Money() {
  const money = useMoney(), goals = useTable('savings_goals'), entries = useTable('savings_entries')
  const [form, setForm] = useState<Partial<SavingsGoal> | null>(null), [deposit, setDeposit] = useState<SavingsGoal | null>(null)
  return <>
    <Tracker table="expenses" title="Money" add="Add expense" empty="No expenses yet." defaults={() => ({ spent_on: today(), category: 'Food' })}
      sort={(a, b) => (b.spent_on + (b.created_at ?? '9')).localeCompare(a.spent_on + (a.created_at ?? '9'))}
      stats={r => {
        const m = r.filter(e => monthOf(e.spent_on) === monthOf(today())), cats: Record<string, number> = {}
        for (const e of m) cats[e.category] = (cats[e.category] ?? 0) + e.amount
        const top = Object.entries(cats).sort((a, b) => b[1] - a[1])[0]
        return [['Spent today', money(sum(r.filter(e => e.spent_on === today()), e => e.amount))], ['Spent this month', money(sum(m, e => e.amount))], ...(top ? [[`Most this month: ${top[0]}`, money(top[1])] as [string, string]] : [])]
      }}
      fields={[{ key: 'amount', label: 'Amount', type: 'number', min: 0, step: 0.01, required: true, half: true }, { key: 'spent_on', label: 'Date', type: 'date', required: true, half: true },
        { key: 'category', label: 'Category', type: 'select', required: true, options: ['Food', 'Transport', 'Home', 'Bills', 'Health', 'Shopping', 'Study', 'Fun', 'Family', 'Travel', 'Other'].map(x => [x, x]) }, { key: 'note', label: 'Note' }]}
      row={e => ({ title: e.note || e.category, sub: `${fmt(e.spent_on)}, ${e.category}`, end: money(e.amount) })}>
      <section className="mb-7">
        <div className="mb-3 flex items-center justify-between"><h2 className="text-xl font-bold">Savings goals</h2><button className="btn-soft" onClick={() => setForm({})}><Plus size={17} />Savings goal</button></div>
        <ul className="grid gap-3 md:grid-cols-2">{goals.map(g => {
          const have = sum(entries.filter(e => e.savings_goal_id === g.id), e => e.amount)
          return <li key={g.id} className="rounded-xl border border-line p-4">
            <div className="flex items-start justify-between gap-2"><button className="text-left font-semibold underline-offset-4 hover:underline" onClick={() => setForm(g)}>{g.name}</button><button className="icon-btn" aria-label={`Add money to ${g.name}`} onClick={() => setDeposit(g)}><PiggyBank size={20} /></button></div>
            <p className="mb-2"><span className="text-2xl font-bold">{money(have)}</span> <span className="text-mute">of {money(g.target_amount)}{g.target_date && ` by ${fmt(g.target_date, { month: 'short', year: 'numeric', day: 'numeric' })}`}</span></p><Bar value={have / g.target_amount * 100} /></li>
        })}</ul>
      </section>
      <h2 className="mb-3 text-xl font-bold">Expenses</h2>
    </Tracker>
    {form && <FormDialog title={form.id ? 'Edit savings goal' : 'New savings goal'} initial={form} onClose={() => setForm(null)} onSave={v => { save('savings_goals', v, form.id) }}
      onDelete={form.id ? () => { remove('savings_goals', form.id!); deleted('Savings goal', [['savings_goals', form.id!]]) } : undefined}
      fields={[{ key: 'name', label: 'Saving for', required: true }, { key: 'target_amount', label: 'Target amount', type: 'number', min: 0.01, step: 0.01, required: true, half: true }, { key: 'target_date', label: 'Target date', type: 'date', half: true }]} />}
    {deposit && getRow('savings_goals', deposit.id) && <FormDialog title={`Add to ${deposit.name}`} initial={{ entry_date: today() }} onClose={() => setDeposit(null)} onSave={v => { save('savings_entries', { ...v, savings_goal_id: deposit.id }) }}
      fields={[{ key: 'amount', label: 'Amount', type: 'number', step: 0.01, required: true, half: true, hint: 'Use a minus for money taken out.' }, { key: 'entry_date', label: 'Date', type: 'date', required: true, half: true }]} />}
  </>
}
