// End-to-end test: production build + real PostgreSQL + Chromium. See docs/TESTING.md.
import { execSync } from 'node:child_process'
import { createReadStream, existsSync, readFileSync, mkdirSync, statSync } from 'node:fs'
import http from 'node:http'
import { extname, join } from 'node:path'
import assert from 'node:assert/strict'
import { chromium, devices } from 'playwright'
import { createClient } from '@supabase/supabase-js'
import { startServer } from './server.mjs'

const conn = { host: process.env.PGHOST ?? '127.0.0.1', port: +(process.env.PGPORT ?? 5432), user: process.env.PGUSER ?? 'postgres', password: process.env.PGPASSWORD, database: process.env.PGDATABASE ?? 'postgres' }
if (!/^(127\.0\.0\.1|localhost)$/.test(conn.host)) throw new Error('This test erases the database. Local servers only.')
const API = 'http://127.0.0.1:54321', KEY = 'sb_publishable_local'
execSync('npx vite build --logLevel error', { stdio: 'inherit', env: { ...process.env, VITE_SUPABASE_URL: API, VITE_SUPABASE_PUBLISHABLE_KEY: KEY } })
const srv = await startServer({ conn }), { pool, state } = srv
const sql = async (q, v) => (await pool.query(q, v)).rows

// Serves dist the way vercel.json tells Vercel to, including the security headers.
const vercel = JSON.parse(readFileSync('vercel.json')), headers = Object.fromEntries(vercel.headers[0].headers.map(h => [h.key, h.value.replace('https://*.supabase.co', API).replace('wss://*.supabase.co', 'ws://127.0.0.1:54321')]))
const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' }
const web = http.createServer((q, r) => { let f = join('dist', new URL(q.url, 'http://x').pathname); if (!existsSync(f) || statSync(f).isDirectory()) f = 'dist/index.html'; r.writeHead(200, { ...headers, 'content-type': TYPES[extname(f)] ?? 'text/plain' }); createReadStream(f).pipe(r) })
await new Promise(r => web.listen(4400, '127.0.0.1', r))
const APP = 'http://127.0.0.1:4400'

const results = []; let failed = 0
const test = async (name, f) => { try { await f(); results.push(`PASS  ${name}`) } catch (e) { failed++; results.push(`FAIL  ${name}\n      ${String(e.message).split('\n').slice(0, 6).join('\n      ')}`) } console.log(results.at(-1)) }
const until = async (f, what, ms = 12000) => { const t = Date.now(); let last; for (;;) { try { last = await f(); if (last) return last } catch (e) { last = e.message } if (Date.now() - t > ms) throw new Error(`timed out: ${what} (${JSON.stringify(last)})`); await new Promise(r => setTimeout(r, 100)) } }

mkdirSync('test-results', { recursive: true })
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined })
const errors = []
const watch = (p, n) => { p.on('pageerror', e => errors.push(`${n}: ${e.message}`)); p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|WebSocket|net::/.test(m.text())) errors.push(`${n}: ${m.text()}`) }) }
const laptopCtx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true })
const phoneCtx = await browser.newContext({ ...devices['Pixel 7'] })
const laptop = await laptopCtx.newPage(), phone = await phoneCtx.newPage()
watch(laptop, 'laptop'); watch(phone, 'phone')
const saved = p => until(() => p.locator('[data-sync="Saved"]:visible').count(), 'Saved indicator')
const pull = p => p.evaluate(() => window.dispatchEvent(new Event('online')))
const login = async (p, email, pw, up) => {
  await p.goto(APP + '/planner')
  if (up) await p.getByRole('button', { name: 'Create an account' }).click()
  await p.getByLabel('Email').fill(email); await p.getByLabel('Password').fill(pw)
  await p.locator('form button.btn-main').click()
}
const pw = 'correct horse 27'

await test('Signed-out visitors see only the sign-in page', async () => { await laptop.goto(APP + '/journal'); await laptop.getByRole('heading', { name: 'Sign in' }).waitFor(); assert.equal(await laptop.locator('nav').count(), 0) })
await test('Registration', async () => { await login(laptop, 'me@example.com', pw, true); await laptop.getByRole('heading', { name: 'Weekly tasks' }).waitFor() })
await test('Wrong password is refused, right one signs in', async () => {
  await login(phone, 'me@example.com', 'wrong password'); await phone.getByRole('alert').waitFor()
  await phone.getByLabel('Password').fill(pw); await phone.locator('form button.btn-main').click(); await phone.getByRole('button', { name: 'Tasks', exact: true }).waitFor()
})

const addTask = async (p, n, d) => { await p.getByRole('button', { name: 'Task', exact: true }).click(); await p.getByLabel('Task name').fill(n); await p.getByLabel('Duration (minutes)').fill(String(d)); await p.getByRole('button', { name: 'Add to library' }).click() }
const drop = async (p, from, x, y) => { const b = await from.boundingBox(); await p.mouse.move(b.x + 40, b.y + 12); await p.mouse.down(); await p.mouse.move(b.x + 60, b.y + 20, { steps: 3 }); await p.mouse.move(x, y, { steps: 10 }); await p.waitForTimeout(60); await p.mouse.up() }
const setScroll = (p, top) => p.locator('[data-scroller]').evaluate((e, t) => { e.scrollTop = t }, top)

await test('Creating a task puts it in the library only', async () => {
  await addTask(laptop, 'Gym', 90); await laptop.locator('[data-task="Gym"]').waitFor(); await saved(laptop)
  assert.equal((await sql(`select * from tasks where name='Gym' and duration_minutes=90 and week_start is not null`)).length, 1)
  assert.equal((await sql('select * from scheduled_tasks')).length, 0)
})
await test('Mouse drag schedules a copy, the original stays, height = duration', async () => {
  await setScroll(laptop, 300)
  const col = laptop.locator('[data-date]').nth(2), c = await col.boundingBox()
  await drop(laptop, laptop.locator('[data-task="Gym"]'), c.x + 60, c.y + 420 + 12)
  const b = laptop.locator('[data-scheduled="Gym"]'); await b.waitFor()
  assert.equal(await b.getAttribute('data-start'), '420'); assert.equal(Math.round((await b.boundingBox()).height), 89)
  assert.equal(await laptop.locator('[data-task="Gym"]').count(), 1); await saved(laptop)
})
await test('One task duplicated onto five days, Monday to Friday', async () => {
  await laptop.locator('[data-scheduled="Gym"] button[data-block]').click(); await laptop.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
  await laptop.getByRole('button', { name: 'Schedule Gym' }).click()
  const picks = laptop.locator('[data-pick]')
  for (let i = 0; i < 7; i++) if ((await picks.nth(i).getAttribute('aria-pressed') === 'true') !== i < 5) await picks.nth(i).click()
  await laptop.getByLabel('Start time').fill('06:30'); await laptop.getByRole('button', { name: 'Add 5 copies' }).click()
  await until(async () => await laptop.locator('[data-scheduled="Gym"]').count() === 5, 'five copies'); await saved(laptop)
  const r = await sql(`select start_date::text, start_minute, task_id from scheduled_tasks where deleted_at is null order by start_date`)
  assert.equal(new Set(r.map(x => x.start_date)).size, 5); assert.ok(r.every(x => x.start_minute === 390)); assert.equal(new Set(r.map(x => x.task_id)).size, 1)
})
await test('Completing and editing one copy leaves the others and the original alone', async () => {
  await setScroll(laptop, 300)
  await laptop.locator('[data-date]').nth(0).getByRole('button', { name: 'Mark Gym done' }).click()
  await laptop.locator('[data-date]').nth(1).locator('button[data-block]').click()
  await laptop.getByLabel('Title').fill('Gym legs'); await laptop.getByLabel('Notes for this copy').fill('Squats'); await laptop.getByRole('dialog').getByRole('button', { name: 'Save' }).click(); await saved(laptop)
  const r = await sql(`select title, notes, completed_at from scheduled_tasks where deleted_at is null order by start_date`)
  assert.equal(r.filter(x => x.completed_at).length, 1); assert.deepEqual(r.map(x => x.title), ['Gym', 'Gym legs', 'Gym', 'Gym', 'Gym']); assert.equal((await sql(`select name from tasks`))[0].name, 'Gym')
})
await test('Editing the original does not change scheduled copies', async () => {
  await laptop.getByRole('button', { name: 'Options for Gym' }).click(); await laptop.getByRole('button', { name: 'Edit', exact: true }).click()
  await laptop.getByLabel('Duration (minutes)').fill('60'); await laptop.getByRole('dialog').getByRole('button', { name: 'Save' }).click(); await saved(laptop)
  assert.ok((await sql(`select duration_minutes d from scheduled_tasks where deleted_at is null`)).every(x => x.d === 90))
})
await test('Move to another day and resize one copy', async () => {
  const src = laptop.locator('[data-date]').nth(2).locator('[data-scheduled]'), to = await laptop.locator('[data-date]').nth(5).boundingBox()
  await drop(laptop, src, to.x + 40, to.y + 600 + 12)
  const b = laptop.locator('[data-date]').nth(5).locator('[data-scheduled="Gym"]'); await b.waitFor(); assert.equal(await b.getAttribute('data-start'), '600')
  await setScroll(laptop, 400)
  const x = await b.boundingBox(); await laptop.mouse.move(x.x + 40, x.y + x.height - 3); await laptop.mouse.down(); await laptop.mouse.move(x.x + 40, x.y + x.height + 27, { steps: 6 }); await laptop.waitForTimeout(60); await laptop.mouse.up()
  await until(async () => await b.getAttribute('data-len') === '120', 'resized'); await saved(laptop)
})
await test('Schedule survives reload', async () => { await laptop.reload(); await until(async () => await laptop.locator('[data-scheduled]').count() === 5, 'copies after reload') })
await laptop.screenshot({ path: 'test-results/planner-laptop.png' })

await test('Laptop changes appear on the phone', async () => { await pull(phone); await phone.getByRole('button', { name: 'Tasks', exact: true }).click(); await phone.locator('[data-task="Gym"]').waitFor() })
await phone.waitForTimeout(400); await phone.screenshot({ path: 'test-results/library-phone.png' })
const touch = await phoneCtx.newCDPSession(phone)
const finger = (type, x, y) => touch.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] })
await test('Phone: press, hold and drag from the library onto the timeline', async () => {
  const before = await phone.locator('[data-scheduled]').count(), b = await phone.locator('[data-task="Gym"]').boundingBox()
  await finger('touchStart', b.x + 60, b.y + 20); await phone.waitForTimeout(450)
  for (let i = 1; i <= 8; i++) { await finger('touchMove', b.x + 60 + i * 5, b.y + 20 - (b.y - 380) * i / 8); await phone.waitForTimeout(30) }
  await phone.waitForTimeout(150); await finger('touchEnd'); await until(async () => await phone.locator('[data-scheduled]').count() === before + 1, 'dropped copy')
  assert.equal(await phone.locator('[data-task="Gym"]').count(), 1); await saved(phone)
})
await test('Phone: a normal swipe scrolls and moves nothing', async () => {
  const at = () => phone.locator('[data-scroller]').evaluate(e => e.scrollTop); await phone.waitForTimeout(300)
  const a = await at(), rows = JSON.stringify(await sql('select id,start_minute,start_date::text from scheduled_tasks order by id')), dir = a > 500 ? 1 : -1, b = await phone.locator('[data-scheduled="Gym"]').first().boundingBox(), y0 = b.y + 40
  await finger('touchStart', 200, y0); for (let i = 1; i <= 8; i++) { await finger('touchMove', 200, y0 + dir * i * 20); await phone.waitForTimeout(16) } await finger('touchEnd'); await phone.waitForTimeout(500)
  assert.notEqual(await at(), a); assert.equal(JSON.stringify(await sql('select id,start_minute,start_date::text from scheduled_tasks order by id')), rows)
})
await test('Phone: tap an empty time to schedule from the library', async () => {
  await setScroll(phone, 0); const n = await phone.locator('[data-scheduled]').count(), c = await phone.locator('[data-date]').boundingBox()
  await phone.touchscreen.tap(c.x + 150, c.y + 135); await phone.getByRole('dialog').getByRole('button', { name: /Gym/ }).click()
  await until(async () => await phone.locator('[data-scheduled]').count() === n + 1, 'tapped copy'); assert.equal(await phone.locator('[data-start="120"]').count(), 1); await saved(phone)
})
await setScroll(phone, 380); await phone.screenshot({ path: 'test-results/planner-phone.png' })

await test('New week: copy from the previous week, history untouched', async () => {
  await pull(laptop); await saved(laptop); const old = JSON.stringify(await sql('select id,version,completed_at from scheduled_tasks order by id'))
  await laptop.getByRole('button', { name: 'Next week' }).click(); assert.equal(await laptop.locator('[data-task]').count(), 0)
  await laptop.getByRole('button', { name: 'Copy from an earlier week' }).click(); await laptop.getByRole('button', { name: 'Copy 1 task' }).click(); await laptop.locator('[data-task="Gym"]').waitFor(); await saved(laptop)
  assert.equal(await laptop.locator('[data-scheduled]').count(), 0, 'nothing is scheduled automatically')
  assert.equal(JSON.stringify(await sql('select id,version,completed_at from scheduled_tasks order by id')), old); assert.equal((await sql('select distinct week_start from tasks')).length, 2)
})

await test('Journal: write on the phone, autosave, read on the laptop', async () => {
  await phone.goto(APP + '/journal'); await phone.getByRole('button', { name: 'Write' }).click(); await phone.getByRole('button', { name: 'Daily entry' }).click()
  await phone.getByLabel('Journal entry').fill('Walked by the lake this evening.\nनमस्ते'); await until(async () => (await sql(`select body from journal_entries`))[0]?.body.includes('नमस्ते'), 'autosaved'); await saved(phone)
  await laptop.goto(APP + '/journal'); await laptop.getByRole('button', { name: /Walked by the lake/ }).click(); assert.match(await laptop.getByLabel('Journal entry').inputValue(), /lake/)
})
await test('Journal: edit, keyword search, date search, calendar, weekly entry', async () => {
  await laptop.getByLabel('Journal entry').fill('Walked by the lake this evening. Saw a heron.'); await until(async () => (await sql(`select body from journal_entries`))[0].body.includes('heron'), 'edit saved')
  await laptop.getByRole('button', { name: 'Write', exact: true }).click(); await laptop.getByRole('button', { name: 'Weekly reflection' }).click(); await laptop.getByLabel('Journal entry').fill('A steady week.'); await until(async () => (await sql(`select 1 from journal_entries where kind='weekly'`)).length, 'weekly saved')
  const list = laptop.locator('section[aria-label=Entries] ol button'); await until(async () => await list.count() === 2, 'two entries')
  await laptop.getByLabel('Search entries').fill('heron'); await until(async () => await list.count() === 1, 'keyword'); await laptop.getByLabel('Search entries').fill('')
  await laptop.getByLabel('Show one date').fill('2020-01-01'); await until(async () => await list.count() === 0, 'date'); await laptop.getByLabel('Show one date').fill('')
  await laptop.getByRole('button', { name: 'Calendar' }).click(); await laptop.getByRole('button', { name: /2 written/ }).waitFor()
})
await laptop.getByRole('button', { name: 'Timeline' }).click(); await laptop.getByRole('button', { name: /Walked by the lake/ }).click(); await laptop.screenshot({ path: 'test-results/journal-laptop.png' })

await test('Installable: manifest, icons and an active service worker', async () => {
  const m = await (await fetch(APP + '/manifest.webmanifest')).json(); assert.equal(m.display, 'standalone'); assert.ok(m.icons.some(i => i.purpose === 'maskable'))
  for (const i of m.icons) assert.equal((await fetch(APP + i.src)).headers.get('content-type'), 'image/png')
  assert.ok(await laptop.evaluate(async () => !!(await navigator.serviceWorker.ready).active)); assert.ok(await phone.evaluate(async () => !!(await navigator.serviceWorker.ready).active))
  const cdp = await laptopCtx.newCDPSession(laptop); const r = await cdp.send('Page.getInstallabilityErrors'); assert.deepEqual(r.installabilityErrors.filter(e => e.errorId !== 'in-incognito'), [])
})
await test('Offline: the app reopens, shows records, and queues edits that are sent later', async () => {
  await phone.waitForTimeout(500); await phoneCtx.setOffline(true); await phone.goto(APP + '/journal'); await phone.getByRole('button', { name: /lake/ }).click()
  await phone.getByLabel('Title (optional)').fill('Lake'); await until(() => phone.locator('[data-sync^="Offline, 1"]:visible').count(), 'offline indicator')
  await phone.reload(); await phone.getByRole('button', { name: /^.*Lake/ }).first().waitFor(); assert.equal((await sql(`select 1 from journal_entries where title='Lake'`)).length, 0)
  await phoneCtx.setOffline(false); await pull(phone); await saved(phone); assert.equal((await sql(`select body from journal_entries where title='Lake'`))[0].body.includes('heron'), true)
})
await test('Different fields edited on two devices are merged', async () => {
  await pull(laptop); await laptop.waitForTimeout(500); await phoneCtx.setOffline(true)
  await phone.getByRole('button', { name: /Lake/ }).first().click(); await phone.getByLabel('Title (optional)').fill('Lake walk'); await phone.waitForTimeout(700)
  await laptop.getByLabel('Journal entry').fill('Body from laptop'); await until(async () => (await sql(`select 1 from journal_entries where body='Body from laptop'`)).length, 'laptop saved')
  await phoneCtx.setOffline(false); await pull(phone); await saved(phone); assert.equal((await sql(`select 1 from journal_entries where body='Body from laptop' and title='Lake walk'`)).length, 1)
})
await test('Same text edited on two devices: nothing overwritten, both can be kept', async () => {
  await pull(laptop); await laptop.waitForTimeout(500); await phoneCtx.setOffline(true); await phone.getByLabel('Journal entry').fill('Phone version'); await phone.waitForTimeout(700)
  await laptop.getByLabel('Journal entry').fill('Laptop version'); await until(async () => (await sql(`select 1 from journal_entries where body='Laptop version'`)).length, 'laptop saved')
  await phoneCtx.setOffline(false); await pull(phone); await phone.getByRole('heading', { name: /Journal entry: Lake walk/ }).waitFor()
  assert.equal((await sql(`select 1 from journal_entries where body='Laptop version'`)).length, 1); await phone.screenshot({ path: 'test-results/conflict-phone.png' })
  await phone.getByRole('button', { name: 'Keep both' }).click(); await saved(phone)
  assert.equal((await sql(`select 1 from journal_entries where body in ('Laptop version','Phone version') and deleted_at is null`)).length, 2)
})
await test('Cloud unreachable: shown as offline, edits kept, then sent', async () => {
  srv.state.down = state.down = true; await laptop.goto(APP + '/habits'); await laptop.getByRole('button', { name: 'Add habit' }).click(); await laptop.getByLabel('Habit', { exact: true }).fill('Read'); await laptop.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
  await until(() => laptop.locator('[data-sync="Offline, 1 waiting"]:visible').count(), 'waiting indicator'); state.down = false; await pull(laptop); await saved(laptop); assert.equal((await sql(`select 1 from habits where name='Read'`)).length, 1)
})
await test('Cloud refuses a change: sync error is shown, other changes still go through', async () => {
  await pool.query('alter table habits add constraint tmp check (name <> $$Bad$$)'); for (const n of ['Bad', 'Good']) { await laptop.getByRole('button', { name: 'Add habit' }).click(); await laptop.getByLabel('Habit', { exact: true }).fill(n); await laptop.getByRole('dialog').getByRole('button', { name: 'Save' }).click() }
  await until(() => laptop.locator('[data-sync="Sync error"]:visible').count(), 'error indicator'); assert.equal((await sql(`select 1 from habits where name='Good'`)).length, 1)
  await pool.query('alter table habits drop constraint tmp'); await pull(laptop); await saved(laptop); assert.equal((await sql(`select 1 from habits where name='Bad'`)).length, 1); await pool.query(`update habits set deleted_at=now() where name in ('Bad','Good')`); await pull(laptop); await until(async () => await laptop.getByText('Bad', { exact: true }).count() === 0, 'removed')
})
await test('Two devices ticking the same habit meet in one record', async () => {
  await pull(phone); await phone.goto(APP + '/habits'); await phone.getByRole('heading', { name: 'Habits' }).waitFor(); await phoneCtx.setOffline(true); await laptopCtx.setOffline(true)
  await laptop.locator('.ring-2').click(); await phone.locator('.ring-2').click(); await laptop.waitForTimeout(300)
  await laptopCtx.setOffline(false); await pull(laptop); await saved(laptop); await phoneCtx.setOffline(false); await pull(phone); await saved(phone); assert.equal((await sql(`select 1 from habit_logs`)).length, 1)
})
await test('Every tracker saves to the cloud', async () => {
  const add = async (path, btn, fill, table) => { await laptop.goto(APP + path); await laptop.getByRole('button', { name: btn }).click(); const d = laptop.getByRole('dialog'); for (const [l, v] of Object.entries(fill)) await d.getByLabel(l, { exact: true }).fill(v); await d.getByRole('button', { name: 'Save' }).click(); await until(async () => (await sql(`select 1 from ${table} where deleted_at is null`)).length === 1, table) }
  await add('/goals', 'Add goal', { Goal: 'GMAT 700' }, 'goals'); await laptop.getByRole('button', { name: 'Milestone' }).click(); await laptop.getByRole('dialog').getByLabel('Milestone').fill('First mock'); await laptop.getByRole('dialog').getByRole('button', { name: 'Save' }).click(); await until(async () => (await sql('select 1 from milestones')).length, 'milestones')
  await add('/projects', 'Add project', { Name: 'Portfolio' }, 'projects'); await add('/time', 'Log time', { 'What did you do?': 'Design', Minutes: '45' }, 'time_entries'); await add('/reading', 'Add book', { Title: 'Deep Work', 'Total pages': '300', 'Current page': '90' }, 'books')
  await add('/fitness', 'Add record', { Activity: 'Run', 'Distance (km)': '5.25', Minutes: '30' }, 'fitness_logs'); await add('/money', 'Add expense', { Amount: '249.50', Note: 'Lunch' }, 'expenses'); await add('/money', 'Savings goal', { 'Saving for': 'Trip', 'Target amount': '50000' }, 'savings_goals')
  await laptop.getByRole('button', { name: 'Add money to Trip' }).click(); await laptop.getByRole('dialog').getByLabel('Amount').fill('5000'); await laptop.getByRole('dialog').getByRole('button', { name: 'Save' }).click(); await until(async () => (await sql('select 1 from savings_entries')).length, 'savings')
  await add('/learning', 'Add item', { Title: 'Excel' }, 'learning_items'); await add('/travel', 'Add place', { Place: 'Hampi' }, 'travel_items'); await laptop.goto(APP + '/mood'); await laptop.getByRole('button', { name: 'Mood 4 of 5' }).click(); await until(async () => (await sql('select 1 from mood_logs where mood=4 and energy is null')).length, 'mood'); await saved(laptop)
})
await laptop.goto(APP + '/'); await laptop.waitForTimeout(700); await laptop.screenshot({ path: 'test-results/today-laptop.png', fullPage: true })
await phone.goto(APP + '/money'); await pull(phone); await phone.waitForTimeout(1200); await phone.screenshot({ path: 'test-results/money-phone.png' })
await test('No page scrolls sideways at phone width', async () => { for (const p of ['/', '/planner', '/journal', '/habits', '/goals', '/projects', '/time', '/mood', '/reading', '/fitness', '/money', '/learning', '/travel', '/settings']) { await phone.goto(APP + p); await phone.waitForTimeout(250); assert.ok(await phone.evaluate(() => [document.documentElement, document.querySelector('main')].every(e => e.scrollWidth <= e.clientWidth + 1)), p) } })

await test('Expired session offline still opens the planner; online it renews itself', async () => {
  await phone.evaluate(() => { const s = JSON.parse(localStorage.getItem('mylife-auth')); s.expires_at = 1; localStorage.setItem('mylife-auth', JSON.stringify(s)) }); await phoneCtx.setOffline(true); await phone.goto(APP + '/planner'); await phone.locator('[data-scroller]').waitFor(); await phone.waitForTimeout(1500); assert.equal(await phone.locator('[data-scroller]').count(), 1)
  await phoneCtx.setOffline(false); await phone.reload(); await saved(phone)
})
await test('Password reset link: choose a new password, sign in with it', async () => {
  const ctx = await browser.newContext(), p = await ctx.newPage(); await p.goto(APP); await p.getByRole('button', { name: 'Forgot password' }).click(); await p.getByLabel('Email').fill('me@example.com'); await p.getByRole('button', { name: 'Send reset link' }).click(); await p.getByRole('alert').waitFor()
  const s = await (await fetch(API + '/auth/v1/token?grant_type=password', { method: 'POST', body: JSON.stringify({ email: 'me@example.com', password: pw }) })).json()
  await p.goto('about:blank'); await p.goto(`${APP}/#access_token=${s.access_token}&refresh_token=${s.refresh_token}&expires_in=3600&expires_at=${s.expires_at}&token_type=bearer&type=recovery`)
  await p.getByRole('heading', { name: 'Choose a new password' }).waitFor(); await p.getByLabel('Password').fill('another good one 28'); await p.getByRole('button', { name: 'Save password' }).click(); await p.getByRole('heading', { level: 1 }).first().waitFor()
  const r = await fetch(API + '/auth/v1/token?grant_type=password', { method: 'POST', body: JSON.stringify({ email: 'me@example.com', password: 'another good one 28' }) }); assert.equal(r.status, 200); await ctx.close()
})

const client = async (email, up) => { const c = createClient(API, KEY, { auth: { persistSession: false } }); const { error } = await c.auth[up ? 'signUp' : 'signInWithPassword']({ email, password: up ? pw : 'another good one 28' }); assert.ifError(error); return c }
const TABLES = (await sql('select unnest(public.synced_tables()) t')).map(x => x.t)
await test('Row level security: another account can read and change nothing', async () => {
  const other = await client('other@example.com', true), before = JSON.stringify(await sql('select id,body,version from journal_entries order by id'))
  for (const t of [...TABLES, 'sync_state']) { const { data } = await other.from(t).select('*'); assert.deepEqual(data, [], t) }
  assert.deepEqual((await other.rpc('pull_changes', { p_since: 0 })).data, [])
  const mine = (await sql(`select id, user_id from journal_entries limit 1`))[0]
  assert.deepEqual((await other.from('journal_entries').update({ body: 'hacked' }).eq('id', mine.id).select()).data, [])
  const r = (await other.rpc('push_changes', { p_changes: [{ table: 'journal_entries', id: mine.id, base: 1, patch: { body: 'hacked' } }, { table: 'sync_state', id: mine.id, base: 0, patch: { seq: 1 } }] })).data; assert.equal(r[0].status, 'missing'); assert.equal(r[1].status, 'error')
  const forged = await other.from('journal_entries').insert({ user_id: mine.user_id, entry_date: '2027-01-01', body: 'forged' }).select(); assert.ok(forged.error || forged.data[0].user_id !== mine.user_id)
  const goal = (await sql('select id from goals'))[0].id; assert.equal((await other.rpc('push_changes', { p_changes: [{ table: 'milestones', id: crypto.randomUUID(), base: 0, patch: { goal_id: goal, title: 'x' } }] })).data[0].code, '23503')
  assert.equal(JSON.stringify(await sql('select id,body,version from journal_entries where user_id=$1 order by id', [mine.user_id])), before)
  assert.ok((await other.from('journal_entries').delete().eq('id', mine.id)).error)
})
await test('Row level security: signed-out requests are refused, every table is covered', async () => {
  const anon = createClient(API, KEY, { auth: { persistSession: false } }); for (const t of TABLES) assert.ok((await anon.from(t).select('*')).error, t); assert.ok((await anon.rpc('pull_changes', { p_since: 0 })).error)
  assert.equal((await sql(`select 1 from pg_class where relnamespace='public'::regnamespace and relkind='r' and not relrowsecurity`)).length, 0)
})
await test('A repeated upload (lost reply) does not duplicate or conflict wrongly', async () => {
  const c = await client('me@example.com'), id = crypto.randomUUID(), ch = [{ table: 'expenses', id, base: 0, patch: { spent_on: '2027-01-02', amount: 10, category: 'Food' } }]
  assert.equal((await c.rpc('push_changes', { p_changes: ch })).data[0].status, 'ok'); assert.equal((await c.rpc('push_changes', { p_changes: ch })).data[0].status, 'conflict'); assert.equal((await sql('select 1 from expenses where id=$1', [id])).length, 1); await c.from('expenses').update({ deleted_at: new Date().toISOString() }).eq('id', id)
})
await test('Lost reply in the app: no duplicate, no false conflict', async () => {
  await laptop.goto(APP + '/travel'); await saved(laptop); let cut = true
  await laptopCtx.route('**/rpc/push_changes', async r => { if (cut && r.request().method() === 'POST') { cut = false; await r.fetch(); await r.abort() } else await r.continue() })
  await laptop.getByRole('button', { name: 'Add place' }).click(); await laptop.getByLabel('Place', { exact: true }).fill('Coorg'); await laptop.getByRole('dialog').getByRole('button', { name: 'Save' }).click(); await until(() => !cut, 'cut reply'); await laptop.waitForTimeout(300); await pull(laptop); await saved(laptop); await laptopCtx.unroute('**/rpc/push_changes'); assert.equal((await sql(`select 1 from travel_items where place='Coorg'`)).length, 1)
})
await test('Backup file restores everything into a brand-new account', async () => {
  await laptop.goto(APP + '/settings'); await saved(laptop); const [d] = await Promise.all([laptop.waitForEvent('download'), laptop.getByRole('button', { name: 'Download full backup' }).click()]); await d.saveAs('test-results/restore.json')
  const [c] = await Promise.all([laptop.waitForEvent('download'), laptop.getByRole('button', { name: 'Export CSV' }).click()]); assert.match(readFileSync(await c.path(), 'utf8'), /Gym legs/)
  const ctx = await browser.newContext(), p = await ctx.newPage(); await login(p, 'fresh@example.com', pw, true); await p.locator('[data-scroller]').waitFor(); await p.goto(APP + '/settings'); await p.getByLabel('Backup file').setInputFiles('test-results/restore.json'); await p.getByText(/records restored/).waitFor(); await saved(p)
  const n = async e => { const o = {}; for (const t of TABLES) o[t] = +(await sql(`select count(*) from ${t} x join auth.users u on u.id=x.user_id where u.email=$1 and x.deleted_at is null`, [e]))[0].count; return o }; assert.deepEqual(await n('fresh@example.com'), await n('me@example.com')); await ctx.close()
})
await test('An idle device downloads almost nothing', async () => { state.stats.bytes = 0; for (let i = 0; i < 10; i++) { await pull(laptop); await laptop.waitForTimeout(150) } assert.ok(state.stats.bytes < 200, `${state.stats.bytes} bytes`) })
await test('Automatic cloud backup: encrypted, decrypts to a file the app can restore', async () => {
  const env = { ...process.env, DATABASE_URL: `postgres://${conn.user}@${conn.host}:${conn.port}/${conn.database}`, BACKUP_EMAIL: 'me@example.com', BACKUP_PASSPHRASE: 'a long test passphrase' }
  execSync('node scripts/cloud-backup.mjs test-results/cloud.enc', { env, stdio: 'pipe' }); assert.ok(!readFileSync('test-results/cloud.enc').includes('Gym')); execSync('node scripts/cloud-backup.mjs decrypt test-results/cloud.enc test-results/cloud.json', { env, stdio: 'pipe' })
  const ctx = await browser.newContext(), p = await ctx.newPage(); await login(p, 'third@example.com', pw, true); await p.locator('[data-scroller]').waitFor(); await p.goto(APP + '/settings'); await p.getByLabel('Backup file').setInputFiles('test-results/cloud.json'); await p.getByText(/records restored/).waitFor(); await saved(p)
  const n = async e => +(await sql(`select count(*) from scheduled_tasks x join auth.users u on u.id=x.user_id where u.email=$1 and x.deleted_at is null`, [e]))[0].count; assert.equal(await n('third@example.com'), await n('me@example.com')); await ctx.close()
})
await test('Signing out removes this device’s copy, the cloud copy stays', async () => {
  await laptop.goto(APP + '/settings'); await saved(laptop); await laptop.getByRole('button', { name: 'Sign out' }).click(); await laptop.getByRole('heading', { name: 'Sign in' }).waitFor(); assert.deepEqual(await laptop.evaluate(async () => (await indexedDB.databases()).map(d => d.name).filter(n => n.startsWith('mylife-'))), [])
  await login(laptop, 'me@example.com', 'another good one 28'); await until(async () => await laptop.locator('[data-scheduled]').count() >= 5, 'data back')
})
await test('No script errors in any page', async () => assert.deepEqual(errors, []))
console.log(`\n${results.length - failed} passed, ${failed} failed`)
await browser.close(); web.close(); await srv.stop(); process.exit(failed ? 1 : 0)
