import pg from 'pg'
import { workerData } from 'node:worker_threads'
import { readFileSync } from 'node:fs'
const { url, initialize, flag, port } = workerData
pg.types.setTypeParser(20, Number)
const client = new pg.Client({
  connectionString: url,
  connectionTimeoutMillis: 5000,
  statement_timeout: 10000,
})
const names = new Map(
  [
    'callId',
    'caseId',
    'pseudoId',
    'elapsedDays',
    'relativeName',
    'relPhone',
    'followTier',
    'consentAudio',
    'clipId',
    'turnIndex',
    'sizeBytes',
    'encryptedBytes',
    'createdAt',
    'expiresAt',
    'keyHex',
    'ivHex',
    'destroyedAt',
    'refId',
    'dispatchedAt',
    'consentChecked',
    'vnCallbot',
    'approvedBy',
    'updatedAt',
    'safeSysMin',
    'safeSysMax',
    'alertSysMin',
    'alertSysMax',
    'urgentSysMin',
    'urgentSysMax',
    'cusumH',
    'personName',
    'lastAt',
  ].map((key) => [key.toLowerCase(), key]),
)
function send(message) {
  port.postMessage(message)
  Atomics.store(flag, 0, 1)
  Atomics.notify(flag, 0)
}
function dialect(sql) {
  if (sql === 'BEGIN IMMEDIATE') return 'BEGIN; SELECT pg_advisory_xact_lock(440022)'
  if (sql === 'BEGIN') return 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY'
  let i = 0
  sql = sql
    .trim()
    .replace(/\?/g, () => '$' + ++i)
    .replaceAll('instr(', 'strpos(')
  if (sql.startsWith('INSERT OR IGNORE'))
    sql = sql.replace(' OR IGNORE', '') + ' ON CONFLICT DO NOTHING'
  if (sql.startsWith('INSERT OR REPLACE'))
    sql = sql.replace(' OR REPLACE', '') + ' ON CONFLICT(key) DO UPDATE SET value=excluded.value'
  if (
    /^INSERT INTO (calls|cases|events|outbox|readings|notifications|audit_log|vnpt_logs|callbacks|call_log|patient_memory|memory_log|patient_reports|report_log)\b/i.test(
      sql,
    )
  )
    sql += ' RETURNING id'
  return sql
}
try {
  await client.connect()
  if (initialize)
    await client.query(readFileSync(new URL('../deploy/sql/runtime.sql', import.meta.url), 'utf8'))
  await client.query('SET search_path TO careloop, public')
  send({ ready: true })
} catch (e) {
  send({ error: 'PostgreSQL: ' + e.message })
}
port.on('message', async ({ sql, values }) => {
  try {
    const result = await client.query(dialect(sql), values)
    const rows = (result.rows || []).map((row) =>
      Object.fromEntries(Object.entries(row).map(([k, v]) => [names.get(k) || k, v])),
    )
    send({ rows, count: result.rowCount })
  } catch (e) {
    send({ error: 'PG ' + e.code + ' ' + e.message })
  }
})
