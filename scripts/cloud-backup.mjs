// Encrypted backup straight from the database, in the format Settings > Restore accepts.
//   node scripts/cloud-backup.mjs OUTPUT            needs DATABASE_URL, BACKUP_EMAIL, BACKUP_PASSPHRASE, SUPABASE_CA_CERT
//   node scripts/cloud-backup.mjs decrypt IN OUT    needs BACKUP_PASSPHRASE
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'

const need = n => process.env[n] || (console.error(`${n} is not set`), process.exit(1))
const pass = need('BACKUP_PASSPHRASE'), [a, b, c] = process.argv.slice(2)
const key = salt => scryptSync(pass, salt, 32, { N: 2 ** 15, maxmem: 2 ** 27 })

if (a === 'decrypt') {
  const f = readFileSync(b), d = createDecipheriv('aes-256-gcm', key(f.subarray(0, 16)), f.subarray(16, 28))
  d.setAuthTag(f.subarray(28, 44))
  writeFileSync(c, Buffer.concat([d.update(f.subarray(44)), d.final()]))
  console.log(`Decrypted to ${c}. It contains your journal in plain text.`)
} else {
  const { default: pg } = await import('pg')
  const url = need('DATABASE_URL'), local = /@(localhost|127\.0\.0\.1)[:/]/.test(url)
  const db = new pg.Client({ connectionString: url, ssl: local ? false : { ca: need('SUPABASE_CA_CERT'), rejectUnauthorized: true } })
  await db.connect()
  const { rows: [u] } = await db.query('select id from auth.users where lower(email) = lower($1)', [need('BACKUP_EMAIL')])
  if (!u) throw new Error('No account uses BACKUP_EMAIL')
  await db.query('begin isolation level repeatable read read only')
  const { rows: names } = await db.query('select unnest(public.synced_tables()) t'), tables = {}
  let total = 0
  for (const { t } of names) {
    tables[t] = (await db.query(`select to_jsonb(x) - 'user_id' r from public.${pg.escapeIdentifier(t)} x where user_id = $1`, [u.id])).rows.map(x => x.r)
    total += tables[t].length
  }
  await db.end()
  const salt = randomBytes(16), iv = randomBytes(12), e = createCipheriv('aes-256-gcm', key(salt), iv)
  const body = Buffer.concat([e.update(JSON.stringify({ app: 'my-life-2027', format: 1, exported_at: new Date().toISOString(), tables })), e.final()])
  writeFileSync(a, Buffer.concat([salt, iv, e.getAuthTag(), body]))
  console.log(`Backed up ${total} records`)
}
