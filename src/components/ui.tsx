import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { restore } from '../sync/store'
import type { TableName } from '../lib/types'

// ---------- categories ----------
const COLOURS: Record<string, string> = {
  Health: '#d9482b', Study: '#2f62d9', Work: '#8b3fc4', Personal: '#c02b7a', Home: '#b07708', Social: '#0e8a8a', Rest: '#6b7280', Finance: '#3b7d2a',
}
const EXTRA = ['#a8512a', '#1d7fb8', '#7a5cd6', '#b8325c', '#7b8016', '#0f8f68']
export const CATEGORIES = Object.keys(COLOURS)
export const colour = (c: string) => COLOURS[c] ?? EXTRA[[...c].reduce((a, x) => a + x.charCodeAt(0), 0) % EXTRA.length]
export const Dot = ({ c }: { c: string }) => <span className="size-2.5 shrink-0 rounded-full" style={{ background: colour(c) }} />

// ---------- dialog ----------
export function Dialog({ title, onClose, children, wide }: { title: string; onClose(): void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  useEffect(() => { ref.current?.showModal() }, [])
  return (
    <dialog ref={ref} aria-labelledby={id} onClose={onClose} onCancel={e => { if (e.target !== ref.current) e.stopPropagation() }}
      onMouseDown={e => { if (e.target === ref.current) ref.current?.close() }}
      className={`md:rounded-2xl ${wide ? 'md:w-[640px]' : 'md:w-[460px]'}`}>
      <div className="flex max-h-[88dvh] flex-col">
        <header className="flex items-center justify-between gap-3 px-5 pt-4 pb-2">
          <h2 id={id} className="text-xl font-bold">{title}</h2>
          <button className="icon-btn -mr-2" aria-label="Close" onClick={() => ref.current?.close()}><X size={20} /></button>
        </header>
        <div className="overflow-y-auto px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">{children}</div>
      </div>
    </dialog>
  )
}

// ---------- forms ----------
export interface Field {
  key: string; label: string
  type?: 'text' | 'textarea' | 'number' | 'date' | 'select' | 'rating' | 'category' | 'time' | 'check'
  options?: [string, string][]; required?: boolean; min?: number; max?: number; step?: number | 'any'; hint?: string; half?: boolean
}
export function FormDialog({ title, fields, initial, onSave, onClose, onDelete, extra, submit = 'Save' }: {
  title: string; fields: Field[]; initial: Record<string, any>; onSave(v: Record<string, any>): void; onClose(): void
  onDelete?(): void; extra?: ReactNode; submit?: string
}) {
  const [v, setV] = useState<Record<string, any>>(initial)
  const uid = useId()
  const send = (e: FormEvent) => {
    e.preventDefault()
    const out: Record<string, any> = {}
    for (const f of fields) {
      let x = v[f.key]
      if (typeof x === 'string' && f.type !== 'textarea') x = x.trim()
      if (f.type === 'number') x = x === '' || x == null ? null : Number(x)
      if ((f.type === 'date' || f.type === 'select' || f.type === 'rating') && !x) x = null
      if (f.type === 'category' && !x) x = 'Personal'
      out[f.key] = x ?? (f.type === 'number' || f.type === 'date' || f.type === 'select' || f.type === 'rating' ? null : f.type === 'check' ? false : '')
    }
    // Send only what changed, so an edit never overwrites a field changed on another device.
    onSave(Object.fromEntries(Object.entries(out).filter(([k, x]) => (initial[k] ?? null) !== x || !initial.id)))
    onClose()
  }
  return (
    <Dialog title={title} onClose={onClose}>
      <form onSubmit={send} className="grid grid-cols-2 gap-x-3 gap-y-3.5 pt-1">
        {fields.map(f => {
          const id = `${uid}-${f.key}`, set = (x: any) => setV({ ...v, [f.key]: x }), val = v[f.key] ?? ''
          return (
            <div key={f.key} className={f.half ? '' : 'col-span-2'}>
              {f.type !== 'check' && <label htmlFor={id} className="mb-1 block text-sm font-medium text-mute">{f.label}</label>}
              {f.type === 'textarea' ? <textarea id={id} className="field" rows={3} value={val} onChange={e => set(e.target.value)} />
                : f.type === 'select' ? (
                  <select id={id} className="field" value={val} required={f.required} onChange={e => set(e.target.value)}>
                    {!f.required && <option value="">None</option>}
                    {f.options!.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                  </select>)
                : f.type === 'rating' ? <Scale label={f.label} value={val || 0} onChange={set} />
                : f.type === 'check' ? (
                  <label className="flex min-h-11 items-center gap-3"><input type="checkbox" className="size-5 accent-accent" checked={!!v[f.key]} onChange={e => set(e.target.checked)} />{f.label}</label>)
                : <input id={id} className="field" type={f.type === 'category' ? 'text' : f.type ?? 'text'} list={f.type === 'category' ? `${uid}-cats` : undefined}
                    required={f.required} min={f.min} max={f.max} step={f.step} value={val} onChange={e => set(e.target.value)} />}
              {f.hint && <p className="mt-1 text-sm text-mute">{f.hint}</p>}
            </div>
          )
        })}
        <datalist id={`${uid}-cats`}>{CATEGORIES.map(c => <option key={c} value={c} />)}</datalist>
        {extra && <div className="col-span-2">{extra}</div>}
        <div className="col-span-2 mt-1 flex items-center gap-2">
          <button className="btn-main flex-1">{submit}</button>
          {onDelete && <button type="button" className="btn-line text-danger" onClick={() => { onDelete(); onClose() }}>Delete</button>}
        </div>
      </form>
    </Dialog>
  )
}

export function Scale({ label, value, onChange }: { label: string; value: number; onChange(n: number): void }) {
  return (
    <div role="group" aria-label={label} className="flex gap-1.5">
      {[1, 2, 3, 4, 5].map(n => (
        <button key={n} type="button" aria-label={`${label} ${n} of 5`} aria-pressed={value === n} onClick={() => onChange(n)}
          className={`h-11 flex-1 rounded-lg border text-base font-semibold ${n <= value ? 'border-accent bg-accent text-bg' : 'border-line'}`}>{n}</button>
      ))}
    </div>
  )
}

// ---------- layout ----------
export function Page({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-5 md:px-8 md:py-8">
      <header className="mb-5 flex flex-wrap items-center justify-between gap-3"><h1 className="text-3xl font-extrabold tracking-tight">{title}</h1>{action}</header>
      {children}
    </div>
  )
}
export const Empty = ({ children }: { children: ReactNode }) => <p className="rounded-xl bg-soft px-5 py-8 text-center text-mute">{children}</p>
export const Bar = ({ value, c = 'var(--accent)' }: { value: number; c?: string }) => (
  <div className="h-2 overflow-hidden rounded-full bg-soft"><div className="h-full rounded-full" style={{ width: `${Math.max(0, Math.min(100, value))}%`, background: c }} /></div>
)
export const Stats = ({ items }: { items: [string, ReactNode][] }) => (
  <dl className="mb-6 flex flex-wrap gap-x-10 gap-y-4 rounded-xl bg-soft px-5 py-4">
    {items.map(([l, v]) => <div key={l}><dt className="text-sm text-mute">{l}</dt><dd className="text-2xl font-bold">{v}</dd></div>)}
  </dl>
)

// ---------- toast ----------
let show: (t: { text: string; undo?: () => void }) => void = () => {}
export const toast = (text: string, undo?: () => void) => show({ text, undo })
export const deleted = (what: string, items: [TableName, string][]) => toast(`${what} deleted`, () => items.forEach(([t, id]) => restore(t, id)))
export function Toaster() {
  const [t, set] = useState<{ text: string; undo?: () => void } | null>(null)
  useEffect(() => { show = set }, [])
  useEffect(() => { if (!t) return; const x = setTimeout(() => set(null), 6000); return () => clearTimeout(x) }, [t])
  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 bottom-20 z-50 flex justify-center px-4 md:bottom-6">
      {t && (
        <div className="pointer-events-auto flex items-center gap-4 rounded-xl bg-ink px-4 py-3 text-bg shadow-lg">
          {t.text}{t.undo && <button className="font-bold underline underline-offset-4" onClick={() => { t.undo!(); set(null) }}>Undo</button>}
        </div>)}
    </div>
  )
}
