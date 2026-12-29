import { useState } from 'react'
import { useAuth } from '../lib/auth'
import { allRows, save, useTable } from '../sync/store'
import { addDays, fmt, stableId, today } from '../lib/dates'
import { Page, Scale } from '../components/ui'

export function useMood(date: string) {
  const { user } = useAuth(), row = useTable('mood_logs').find(m => m.log_date === date)
  const set = async (p: { mood?: number; energy?: number; note?: string }) => {
    const old = allRows('mood_logs').find(m => m.log_date === date)
    if (old) save('mood_logs', { ...p, ...(old.deleted_at && { deleted_at: null }) }, old.id)
    else save('mood_logs', { log_date: date, mood: null, energy: null, note: '', ...p }, await stableId('mood', user!.id, date))
  }
  return [row, set] as const
}
export function Mood() {
  const [date, setDate] = useState(today()), [row, set] = useMood(date), logs = useTable('mood_logs')
  const days = Array.from({ length: 30 }, (_, i) => addDays(today(), i - 29))
  return (
    <Page title="Mood and energy">
      <div className="grid max-w-xl gap-4">
        <label className="text-sm font-medium text-mute">Date<input type="date" className="field mt-1" value={date} max={today()} onChange={e => e.target.value && setDate(e.target.value)} /></label>
        <div><p className="mb-1 font-semibold">Mood</p><Scale label="Mood" value={row?.mood ?? 0} onChange={mood => void set({ mood })} /></div>
        <div><p className="mb-1 font-semibold">Energy</p><Scale label="Energy" value={row?.energy ?? 0} onChange={energy => void set({ energy })} /></div>
        <label className="font-semibold">Note (optional)<textarea key={date + (row?.note ?? '')} className="field mt-1 font-normal" rows={2} defaultValue={row?.note ?? ''} onBlur={e => { if (e.target.value !== (row?.note ?? '')) void set({ note: e.target.value }) }} /></label>
      </div>
      {logs.length > 0 && (['mood', 'energy'] as const).map(k => (
        <section key={k} className="mt-8"><h2 className="mb-2 text-xl font-bold">{k === 'mood' ? 'Mood' : 'Energy'}, last 30 days</h2>
          <div className="flex h-28 items-end gap-1 border-b border-line" role="img" aria-label={`${k} from 1 to 5 for each of the last 30 days`}>
            {days.map(d => { const m = logs.find(l => l.log_date === d); return <div key={d} title={m?.[k] ? `${fmt(d)}: ${m[k]}` : fmt(d)} className="flex-1 rounded-t bg-accent" style={{ height: `${(m?.[k] ?? 0) * 20}%` }} /> })}</div>
          <p className="mt-1 flex justify-between text-sm text-mute"><span>{fmt(days[0])}</span><span>Today</span></p></section>))}
    </Page>)
}
