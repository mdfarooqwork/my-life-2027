// Dates are plain 'YYYY-MM-DD' strings and times are minutes after midnight,
// so a 7:00 block stays at 7:00 whatever time zone a device is in.
const pad = (n: number) => String(n).padStart(2, '0')
export const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const today = () => iso(new Date())
const utc = (s: string) => new Date(s + 'T00:00:00Z')
export const addDays = (s: string, n: number) => { const d = utc(s); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
export const weekday = (s: string) => (utc(s).getUTCDay() + 6) % 7 // Monday = 0
export const monday = (s: string) => addDays(s, -weekday(s))
export const weekDays = (m: string) => Array.from({ length: 7 }, (_, i) => addDays(m, i))
export const fmt = (s: string, o: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' }) =>
  utc(s).toLocaleDateString('en-GB', { ...o, timeZone: 'UTC' })
export const weekLabel = (m: string) => `${fmt(m)} – ${fmt(addDays(m, 6), { day: 'numeric', month: 'short', year: 'numeric' })}`
export const clock = (m: number) => `${pad(Math.floor(m / 60) % 24)}:${pad(m % 60)}`
export const toMin = (s: string) => { const [h, m] = s.split(':').map(Number); return h * 60 + m }
export const dur = (m: number) => m < 60 ? `${m} min` : m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m / 60} h`
export const nowMin = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes() }
export const monthOf = (s: string) => s.slice(0, 7)
export const addMonths = (ym: string, n: number) => {
  const [y, m] = ym.split('-').map(Number), d = new Date(Date.UTC(y, m - 1 + n, 1))
  return d.toISOString().slice(0, 7)
}
/** Six Monday-first weeks covering a month. */
export const monthGrid = (ym: string) => { const s = monday(ym + '-01'); return Array.from({ length: 42 }, (_, i) => addDays(s, i)) }

/** Same inputs give the same id on every device, so two devices ticking the same day meet in one record. */
export async function stableId(...parts: string[]) {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(parts.join('|')))).slice(0, 16)
  h[6] = (h[6] & 15) | 128; h[8] = (h[8] & 63) | 128
  const x = [...h].map(b => b.toString(16).padStart(2, '0')).join('')
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`
}
