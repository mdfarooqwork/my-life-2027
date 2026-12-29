import { allRows, getRow, save } from '../sync/store'
import { SYSTEM } from '../sync/merge'
import { TABLES, type JournalEntry, type TableName } from './types'

export function download(name: string, data: string, type: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([data], { type }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10000)
}

export function journalMarkdown(entries: JournalEntry[]) {
  return '# Journal\n\n' + [...entries].sort((a, b) => a.entry_date.localeCompare(b.entry_date))
    .map(e => `## ${e.entry_date}${e.kind === 'weekly' ? ' (weekly reflection)' : ''}${e.title ? ': ' + e.title : ''}\n\n${e.body}\n`).join('\n')
}

/** Everything, including recently deleted records. */
export function backupJson() {
  return JSON.stringify({
    app: 'my-life-2027', format: 1, exported_at: new Date().toISOString(),
    tables: Object.fromEntries(TABLES.map(t => [t, allRows(t)])),
  }, null, 1)
}

export function csv(table: TableName) {
  const rows = allRows(table).filter(r => !r.deleted_at) as Record<string, any>[]
  const cols = [...new Set(rows.flatMap(r => Object.keys(r)))].filter(c => !['version', 'seq', 'deleted_at'].includes(c))
  const cell = (v: any) => {
    let s = v == null ? '' : String(v)
    if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = "'" + s // stop spreadsheets running text as a formula
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  return '\ufeff' + [cols.join(','), ...rows.map(r => cols.map(c => cell(r[c])).join(','))].join('\r\n')
}

/** Adds back records that are missing or deleted. Never changes a record that still exists. */
export function restoreBackup(text: string, uid: string): { added: number; kept: number } {
  let file: any
  try { file = JSON.parse(text) } catch { throw new Error('That file isn’t a backup from this app.') }
  if (file?.app !== 'my-life-2027' || file.format !== 1 || typeof file.tables !== 'object') throw new Error('That file isn’t a backup from this app.')
  let added = 0, kept = 0
  for (const t of TABLES) {
    for (const row of file.tables[t] ?? []) {
      if (!row?.id || row.deleted_at) continue
      const id = t === 'profiles' ? uid : row.id
      const now = getRow(t, id)
      if (now && !now.deleted_at) { kept++; continue }
      const patch: Record<string, any> = Object.fromEntries(Object.entries(row).filter(([k]) => !SYSTEM.has(k)))
      if (!now && row.created_at) patch.created_at = row.created_at
      save(t, { ...patch, deleted_at: null } as any, id)
      added++
    }
  }
  return { added, kept }
}
