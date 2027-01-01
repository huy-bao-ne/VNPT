import pg from 'pg'
import { workerData } from 'node:worker_threads'
import { readFileSync } from 'node:fs'
const { url, initialize, flag, port } = workerData
pg.types.setTypeParser(20, Number)
// Mất kết nối thì nối lại ở giao dịch kế tiếp. Giao dịch đang dở phải hỏng trọn vẹn:
// nối lại giữa chừng sẽ làm phần còn lại được ghi riêng lẻ, thiếu nửa đầu.
let client = null
let alive = false
let inside = false
async function open() {
  const next = new pg.Client({
    connectionString: url,
    connectionTimeoutMillis: 5000,
    statement_timeout: 10000,
  })
  const drop = () => {
    if (client === next) alive = false
  }
  next.on('error', drop)
  next.on('end', drop)
  client = next
  try {
    await next.connect()
  } catch (e) {
    next.end().catch(() => {})
    throw e
  }
  alive = true
}
const PATH = 'SET search_path TO careloop, public'
async function query(sql, values) {
  const opening = sql.startsWith('BEGIN')
  const closing = sql === 'ROLLBACK' || sql === 'COMMIT'
  if (opening) inside = false
  if (!alive) {
    if (sql === 'ROLLBACK') {
      inside = false
      return { rows: [], rowCount: 0 }
    }
    if (inside) {
      if (closing) inside = false
      throw Error('Mất kết nối giữa giao dịch')
    }
    await open()
    await client.query(PATH)
  }
  try {
    const result = await client.query(dialect(sql), values)
    if (opening) inside = true
    return result
  } catch (e) {
    // Lỗi câu lệnh thì kết nối còn dùng được. Lỗi khác là đã mất kết nối.
    if (!e.severity || ['FATAL', 'PANIC'].includes(e.severity)) alive = false
    throw e
  } finally {
    if (closing) inside = false
  }
}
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
  await open()
  if (initialize)
    await client.query(readFileSync(new URL('../deploy/sql/runtime.sql', import.meta.url), 'utf8'))
  await client.query(PATH)
  send({ ready: true })
} catch (e) {
  send({ error: 'PostgreSQL: ' + e.message })
}
port.on('message', async ({ sql, values }) => {
  try {
    const result = await query(sql, values)
    const rows = (result.rows || []).map((row) =>
      Object.fromEntries(Object.entries(row).map(([k, v]) => [names.get(k) || k, v])),
    )
    send({ rows, count: result.rowCount })
  } catch (e) {
    send({ error: 'PG ' + e.code + ' ' + e.message })
  }
})
