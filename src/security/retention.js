import { redact } from '../safety.js'

// Chính sách lưu trữ và xóa dữ liệu. Một bảng duy nhất, trang Bảo mật đọc bảng này để hiển thị
// nên điều ghi trên màn hình luôn khớp với điều máy thật sự làm.
const day = 86400000
export const ERASED = 'Đã xóa theo yêu cầu'

export const POLICY = [
  { key: 'audio', name: 'Ghi âm cuộc gọi', days: 30, how: 'Hủy khóa giải mã và xóa tệp mã hóa' },
  {
    key: 'agents',
    name: 'Vết Agent và thời gian lượt nói',
    days: 30,
    how: 'Không có lời nói hay tên người bệnh',
  },
  {
    key: 'shadow',
    name: 'Câu đối chiếu mô hình',
    days: 30,
    how: 'Đã che thông tin cá nhân, câu bác sĩ đã gán nhãn thì giữ lại',
  },
  {
    key: 'keys',
    name: 'Mã chống gửi trùng',
    days: 2,
    how: 'Xóa',
    sql: 'DELETE FROM call_keys WHERE at<?',
  },
  {
    key: 'vnpt',
    name: 'Nhật ký gọi dịch vụ VNPT',
    days: 90,
    how: 'Xóa',
    sql: "DELETE FROM vnpt_logs WHERE at<? AND action!='ocr_prescription'",
  },
  {
    key: 'notices',
    name: 'Thông báo của ca đã đóng',
    days: 180,
    how: 'Xóa, ca đang mở thì giữ',
    sql: "DELETE FROM notifications WHERE at<? AND caseId IN (SELECT id FROM cases WHERE status='closed')",
  },
  {
    key: 'outbox',
    name: 'Hàng đợi thông báo đã phát',
    days: 30,
    how: 'Xóa',
    sql: "DELETE FROM outbox WHERE at<? AND status='dispatched'",
  },
  {
    key: 'audit',
    name: 'Nhật ký kiểm toán',
    days: 365,
    how: 'Chỉ thêm, không sửa được. Hết hạn mới xóa',
    sql: 'DELETE FROM audit_log WHERE at<?',
  },
  {
    key: 'records',
    name: 'Hồ sơ, cuộc gọi, ca và báo cáo',
    days: null,
    how: 'Giữ tới khi người bệnh yêu cầu xóa. Thời hạn chính thức do cơ sở y tế quyết định',
  },
]

export function sweep(run, now) {
  const removed = {}
  for (const p of POLICY)
    if (p.sql) {
      const n = Number(run(p.sql, now - p.days * day).changes)
      if (n) removed[p.key] = n
    }
  return removed
}

// Xóa dữ liệu của một người. Giữ lại mã ca, thời điểm và mức ưu tiên để số liệu vận hành không
// sai, mọi thứ nhận ra được người bệnh hoặc lời họ nói đều bị xóa. Chạy trong một giao dịch.
export function erase({ run, all }, person) {
  const id = person.id
  const mine = '(SELECT id FROM cases WHERE person=?)'
  const calls = '(SELECT id FROM calls WHERE person=?)'
  run(`UPDATE events SET note='' WHERE caseId IN ${mine}`, id)
  run(`UPDATE notifications SET message='',recipient='' WHERE caseId IN ${mine}`, id)
  run(`UPDATE notifications SET message='',recipient='' WHERE callId IN ${calls}`, id)
  for (const row of all('SELECT id,payload FROM outbox'))
    if (namesPerson(row.payload, person)) run("UPDATE outbox SET payload='{}' WHERE id=?", row.id)
  run(`DELETE FROM outbox WHERE refId IN ${mine} AND status='dispatched'`, id)
  run(`DELETE FROM turn_timing WHERE callId IN ${calls}`, id)
  run(`DELETE FROM call_keys WHERE callId IN ${calls}`, id)
  run("UPDATE calls SET turns='[]' WHERE person=?", id)
  run("UPDATE cases SET quote='',detail='' WHERE person=?", id)
  for (const table of [
    'patient_memory',
    'memory_log',
    'call_summaries',
    'report_log',
    'patient_reports',
    'call_watch',
    'call_log',
    'callbacks',
    'readings',
    'wellness',
    'wellness_reset',
    'baseline_resets',
    'risk_log',
    'risk_tasks',
    'risk_state',
    'medication_checks',
    'medication_check_log',
  ])
    run(`DELETE FROM ${table} WHERE person=?`, id)
  for (const row of all('SELECT day,data FROM daily_briefings')) {
    const data = JSON.parse(row.data)
    const items = data.items.filter((x) => x.personId !== id)
    if (items.length !== data.items.length)
      run(
        'UPDATE daily_briefings SET data=? WHERE day=?',
        JSON.stringify({ ...data, items }),
        row.day,
      )
  }
  const own = new Set(all('SELECT id FROM cases WHERE person=?', id).map((c) => 'CA-' + c.id))
  own.add(person.pseudoId)
  for (const row of all("SELECT id,target,detail FROM audit_log WHERE detail!='[đã xóa]'"))
    if (namesPerson(row.detail, person) || (own.has(row.target) && calledBy(row.detail, person)))
      run("UPDATE audit_log SET detail='[đã xóa]' WHERE id=?", row.id)
  for (const row of all('SELECT id,refId,detail FROM vnpt_logs'))
    if (row.refId === person.pseudoId || namesPerson(row.detail, person))
      run("UPDATE vnpt_logs SET detail='' WHERE id=?", row.id)
  run(
    `UPDATE people SET name=?,year=0,sex='',med='',daily=0,days=0,relative=0,lookup='',condition='',
     dispensed=0,elapsedDays=0,relativeName='',phone='',relPhone='',address='',mode='erased' WHERE id=?`,
    ERASED,
    id,
  )
  run(
    `UPDATE d1_identity SET name=?,phone='',address='',relative=0,relativeName='',relPhone='',consentAudio=0 WHERE id=?`,
    ERASED,
    id,
  )
  run(
    `UPDATE d2_clinical SET year=0,sex='',condition='',med='',daily=0,days=0,dispensed=0,mode='erased' WHERE pseudoId=?`,
    person.pseudoId,
  )
  // Màn hình đang mở và bảng nguy cơ tạm giữ trong bộ nhớ đều chờ số này đổi mới tải lại.
  run('UPDATE changes SET v=v+1 WHERE id=1')
}
const namesPerson = (text, p) =>
  Boolean(text) && [p.name, p.phone, p.relPhone, p.relativeName].some((x) => x && text.includes(x))
// Ghi chú thường gọi “bác Huy” chứ không ghi đủ họ tên.
const calledBy = (text, p) => /\[(?:BAC|NGUOI_THAN|SDT|DIA_CHI)\]/.test(redact(text || '', p))
