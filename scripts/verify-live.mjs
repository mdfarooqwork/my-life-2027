// Checks your REAL Supabase project: sign-in, saving, sync between two sessions, live updates and access control.
// Add TEST_EMAIL_A, TEST_PASSWORD_A, TEST_EMAIL_B, TEST_PASSWORD_B to .env.local first. See docs/SETUP.md.
import { createClient } from '@supabase/supabase-js'
const { VITE_SUPABASE_URL: url, VITE_SUPABASE_PUBLISHABLE_KEY: key, TEST_EMAIL_A: ea, TEST_PASSWORD_A: pa, TEST_EMAIL_B: eb, TEST_PASSWORD_B: pb } = process.env
if (!url || !key || !ea || !pa || !eb || !pb) { console.error('Missing values in .env.local'); process.exit(1) }
let bad = 0
const check = (n, ok, why = '') => { if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${ok ? '' : '  ' + why}`) }
const make = () => createClient(url, key, { auth: { persistSession: false } })
const laptop = make(), phone = make(), other = make(), anon = make()
const sign = async (c, email, password, n) => { const { data, error } = await c.auth.signInWithPassword({ email, password }); check(`Sign in: ${n}`, !error, error?.message); if (error) process.exit(1); return data.user.id }
const A = await sign(laptop, ea, pa, 'account A, laptop'); await sign(phone, ea, pa, 'account A, phone'); await sign(other, eb, pb, 'account B')

let live = false
const ch = phone.channel('check').on('postgres_changes', { event: '*', schema: 'public', table: 'sync_state', filter: `user_id=eq.${A}` }, () => { live = true })
await new Promise(r => { const t = setTimeout(r, 10000); ch.subscribe(s => { if (s === 'SUBSCRIBED') { clearTimeout(t); setTimeout(r, 2000) } }) })

const id = crypto.randomUUID(), push = (c, base, patch) => c.rpc('push_changes', { p_changes: [{ table: 'journal_entries', id, base, patch }] })
const { data: r1, error: e1 } = await push(laptop, 0, { entry_date: '2027-01-01', title: 'Connection check', body: 'safe to delete' })
check('Save a journal entry', r1?.[0]?.status === 'ok', e1?.message ?? r1?.[0]?.message)
const { data: got } = await phone.rpc('pull_changes', { p_since: (r1?.[0]?.row?.seq ?? 1) - 1 })
check('Second session receives it', got?.some(x => x.row.id === id))
await new Promise(r => setTimeout(r, 4000))
check('Live update signal (without it, devices still sync within a minute)', live)
await push(phone, 1, { body: 'edited on phone' })
const { data: r2 } = await push(laptop, 1, { body: 'edited on laptop' })
check('A stale edit is not applied over a newer one', r2?.[0]?.status === 'conflict')

const { data: tables, error: te } = await laptop.rpc('synced_tables'); check('Table list', !te, te?.message)
for (const t of [...(tables ?? []), 'sync_state']) {
  const { data } = await other.from(t).select('user_id').eq('user_id', A); const { data: d2, error } = await anon.from(t).select('user_id').limit(1)
  if (data?.length || (!error && d2?.length)) check(`Private: ${t}`, false, 'readable by someone else')
}
check('Checked every table for access by account B and signed-out visitors', true)
const { data: h } = await other.from('journal_entries').update({ body: 'x' }).eq('id', id).select(); check('Account B cannot change account A’s entry', !h?.length)
await push(laptop, 2, { deleted_at: new Date().toISOString() })
await laptop.removeAllChannels(); await phone.removeAllChannels()
console.log(bad ? `\n${bad} checks failed` : '\nAll checks passed'); process.exit(bad ? 1 : 0)
