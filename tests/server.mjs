// TEST ONLY. A small stand-in for Supabase: real PostgreSQL with the real migrations and
// policies, behind just enough of the Auth and REST APIs for supabase-js.
import http from 'node:http'
import { createHmac, randomUUID, scryptSync } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import pg from 'pg'

const SECRET = 'test-secret'
const b64 = x => Buffer.from(typeof x === 'string' ? x : JSON.stringify(x)).toString('base64url')
const sign = p => { const h = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64(p)}`; return `${h}.${createHmac('sha256', SECRET).update(h).digest('base64url')}` }
const verify = t => {
  const [h, p, s] = t.split('.')
  if (createHmac('sha256', SECRET).update(`${h}.${p}`).digest('base64url') !== s) return null
  const c = JSON.parse(Buffer.from(p, 'base64url'))
  return c.exp * 1000 > Date.now() ? c : null
}

export async function startServer({ port = 54321, conn }) {
  const pool = new pg.Pool({ ...conn, max: 10 })
  await pool.query(`
    drop schema if exists public cascade; create schema public; drop schema if exists auth cascade; create schema auth;
    do $$ begin create role anon nologin; exception when duplicate_object then null; end $$;
    do $$ begin create role authenticated nologin; exception when duplicate_object then null; end $$;
    grant usage on schema public, auth to anon, authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant execute on functions to anon, authenticated;
    create table auth.users (id uuid primary key, email text unique, pw text);
    create function auth.uid() returns uuid language sql stable as $f$ select (nullif(current_setting('request.jwt.claims', true), '')::jsonb->>'sub')::uuid $f$;
    drop publication if exists supabase_realtime; create publication supabase_realtime;`)
  for (const f of readdirSync('supabase/migrations').sort()) await pool.query(readFileSync(`supabase/migrations/${f}`, 'utf8'))

  const refresh = new Map(), stats = { calls: {}, bytes: 0 }, hash = p => scryptSync(p, 'salt', 32).toString('hex')
  const state = { down: false, ttl: 3600, stats, pool, sockets: 0 }
  const session = u => {
    const now = Math.floor(Date.now() / 1000), r = randomUUID()
    refresh.set(r, u)
    return { access_token: sign({ sub: u.id, role: 'authenticated', aud: 'authenticated', email: u.email, exp: now + state.ttl }), token_type: 'bearer', expires_in: state.ttl, expires_at: now + state.ttl, refresh_token: r, user: user(u) }
  }
  const user = u => ({ id: u.id, aud: 'authenticated', role: 'authenticated', email: u.email, app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() })
  const server = http.createServer(async (req, res) => {
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*, authorization, apikey, content-type, x-client-info, x-supabase-api-version, content-profile, accept-profile, prefer', 'access-control-allow-methods': '*' }
    const send = (code, body) => { const s = body === undefined ? '' : JSON.stringify(body); stats.bytes += s.length; res.writeHead(code, { ...cors, 'content-type': 'application/json' }); res.end(s) }
    if (state.down) return req.socket.destroy()
    if (req.method === 'OPTIONS') return send(200)
    let raw = ''; for await (const c of req) raw += c
    const body = raw ? JSON.parse(raw) : {}, url = new URL(req.url, 'http://x'), path = url.pathname
    const claims = verify((req.headers.authorization ?? '').replace('Bearer ', '').split('.').length === 3 ? req.headers.authorization.replace('Bearer ', '') : 'a.b.c')
    stats.calls[path] = (stats.calls[path] ?? 0) + 1
    try {
      if (path === '/auth/v1/signup') {
        const u = { id: randomUUID(), email: body.email }
        try { await pool.query('insert into auth.users values ($1,$2,$3)', [u.id, u.email, hash(body.password)]) } catch { return send(422, { code: 'user_already_exists', message: 'User already registered' }) }
        return send(200, session(u))
      }
      if (path === '/auth/v1/token') {
        if (url.searchParams.get('grant_type') === 'refresh_token') { const u = refresh.get(body.refresh_token); return u ? send(200, session(u)) : send(400, { code: 'refresh_token_not_found', message: 'Invalid Refresh Token' }) }
        const { rows: [u] } = await pool.query('select * from auth.users where email=$1 and pw=$2', [body.email, hash(body.password)])
        return u ? send(200, session(u)) : send(400, { code: 'invalid_credentials', message: 'Invalid login credentials' })
      }
      if (path === '/auth/v1/recover') return send(200, {})
      if (path === '/auth/v1/logout') return send(204)
      if (path === '/auth/v1/user') {
        if (!claims) return send(401, { message: 'invalid JWT' })
        if (req.method === 'PUT' && body.password) await pool.query('update auth.users set pw=$2 where id=$1', [claims.sub, hash(body.password)])
        return send(200, user({ id: claims.sub, email: claims.email }))
      }
      const fn = path.match(/^\/rest\/v1\/rpc\/(\w+)$/), tb = path.match(/^\/rest\/v1\/(\w+)$/)
      if (req.headers.authorization && !claims && req.headers.authorization.split('.').length === 3) return send(401, { code: 'PGRST303', message: 'JWT expired' })
      const c = await pool.connect()
      try {
        await c.query('begin')
        await c.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(claims ?? {})])
        await c.query(`set local role ${claims ? 'authenticated' : 'anon'}`)
        let out
        if (fn) {
          const k = Object.keys(body)
          out = (await c.query(`select public.${fn[1]}(${k.map((x, i) => `${x} => $${i + 1}`)}) r`, k.map(x => typeof body[x] === 'object' ? JSON.stringify(body[x]) : body[x]))).rows[0].r
          if (typeof out === 'string') out = +out
        } else if (tb && req.method === 'GET') out = (await c.query(`select * from public.${tb[1]}`)).rows
        else if (tb && req.method === 'POST') { const k = Object.keys(body); out = (await c.query(`insert into public.${tb[1]} (${k}) values (${k.map((_, i) => '$' + (i + 1))}) returning *`, Object.values(body))).rows }
        else if (tb && req.method === 'PATCH') { const k = Object.keys(body); out = (await c.query(`update public.${tb[1]} set ${k.map((x, i) => `${x}=$${i + 1}`)} returning *`, Object.values(body))).rows }
        else if (tb && req.method === 'DELETE') out = (await c.query(`delete from public.${tb[1]} returning *`)).rows
        else throw Object.assign(new Error('not found'), { code: 'PGRST202' })
        await c.query('commit')
        send(200, out)
      } catch (e) { await c.query('rollback'); send(e.code === '42501' ? 403 : 400, { code: e.code, message: e.message }) } finally { c.release() }
    } catch (e) { send(500, { message: e.message }) }
  })
  await new Promise(r => server.listen(port, '127.0.0.1', r))
  return { ...state, state, async stop() { server.closeAllConnections(); server.close(); await pool.end() } }
}
