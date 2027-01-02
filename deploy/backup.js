// Sao lưu kho SQLite khi máy chủ vẫn đang chạy, rồi kiểm tra bản sao trước khi báo xong.
//   node deploy/backup.js                         sao lưu data/demo.sqlite vào data/backup/
//   node deploy/backup.js --from <kho> --to <tệp>
//   node deploy/backup.js --check <tệp>           chỉ kiểm tra một bản sao
// Phục hồi: dừng máy chủ, đổi tên kho cũ, chép bản sao vào đúng tên kho rồi chạy lại. Lệnh này không
// tự ghi đè kho đang dùng. PostgreSQL thì dùng pg_dump và pg_restore.
import { existsSync, mkdirSync, rmSync } from 'node:fs'
import { dirname } from 'node:path'
import { backup, DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'

export function checkBackup(path) {
  const db = new DatabaseSync(path, { readOnly: true })
  try {
    const { integrity_check: whole } = db.prepare('PRAGMA integrity_check').get()
    const broken = db.prepare('PRAGMA foreign_key_check').all().length
    const count = (table) => db.prepare(`SELECT count(*) AS n FROM ${table}`).get().n
    if (whole !== 'ok' || broken) throw Error(`Bản sao bị hỏng: ${whole}, ${broken} liên kết sai.`)
    return { people: count('people'), calls: count('calls'), cases: count('cases') }
  } finally {
    db.close()
  }
}
export async function saveBackup(from, to) {
  if (!existsSync(from)) throw Error('Không thấy kho dữ liệu: ' + from)
  if (existsSync(to)) throw Error('Tệp sao lưu đã có, không ghi đè: ' + to)
  mkdirSync(dirname(to), { recursive: true })
  const db = new DatabaseSync(from, { readOnly: true })
  try {
    await backup(db, to)
  } finally {
    db.close()
  }
  try {
    return checkBackup(to)
  } catch (e) {
    rmSync(to, { force: true })
    throw e
  }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const arg = (name) => process.argv[process.argv.indexOf('--' + name) + 1]
  const has = (name) => process.argv.includes('--' + name)
  const root = fileURLToPath(new URL('../data/', import.meta.url))
  if (has('check')) console.log('Bản sao tốt:', checkBackup(arg('check')))
  else {
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')
    const to = has('to') ? arg('to') : `${root}backup/careloop-${stamp}.sqlite`
    const out = await saveBackup(has('from') ? arg('from') : root + 'demo.sqlite', to)
    console.log('Đã sao lưu và kiểm tra:', to, out)
  }
}
