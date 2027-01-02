// Sổ thuốc của một cuộc gọi: ghép các lượt nói thành từng thuốc riêng, kèm lượt nói và lịch sử sửa lời.
// Chỉ đọc lại các lời đã lưu trong medication_checks, không đoán tên và không sửa lời gốc.
import { correctionAt, strengthsIn } from './medicine-context.js'

// Tên đã rõ. Tên chỉ nghe gần giống thì vẫn coi là chưa biết tên.
const SURE = ['MATCHED', 'MISMATCH', 'HIGH_RISK_CONFLICT']
const named = (d) =>
  Boolean(d.name) &&
  (SURE.includes(d.state) || ['strength_differs', 'other_person'].includes(d.reason))
const FACTS = ['mg', 'count', 'perDay', 'use']
const facts = (d) => Object.fromEntries(FACTS.filter((k) => d[k] !== undefined).map((k) => [k, d[k]])) // prettier-ignore
const shot = (m) => ({ name: m.name, verification: m.verification, ...facts(m) })
const ANOTHER = /(?<!\p{L})(?:thêm|nữa|còn|cả|với|và|cũng)(?!\p{L})/u
const low = (s) => s.toLowerCase().normalize('NFC')
const denies = (text, m) =>
  [m.name, m.heard].filter(Boolean).some((n) => new RegExp(`(?:không|hổng|hông|chẳng) phải (?:là )?(?:thuốc |viên )?${low(n).replace(/[^\p{L}\p{N} ]/gu, '.')}`, 'u').test(text)) // prettier-ignore

// checks: các dòng medication_checks của cùng cuộc gọi, theo thứ tự thời gian.
export function medicineLedger(checks) {
  const list = []
  const add = (d, turn, at, check) => {
    const sure = named(d)
    const m = {
      id: 'T' + (list.length + 1),
      name: sure ? d.name : null,
      heard: d.heard ?? null,
      verification: d.state,
      reason: d.reason ?? null,
      ...(d.other ? { owner: 'other' } : { owner: 'self' }),
      ...facts(d),
      sourceTurn: turn,
      updatedTurn: turn,
      at,
      check,
      history: [],
    }
    list.push(m)
    return m
  }
  const change = (m, turn, at, kind, set) => {
    const before = shot(m)
    Object.assign(m, set, { updatedTurn: turn })
    const after = shot(m)
    if (JSON.stringify(before) !== JSON.stringify(after)) m.history.push({ turn, at, kind, before, after }) // prettier-ignore
  }
  const rename = (m, d, turn, at, kind) =>
    change(m, turn, at, kind, {
      name: d.name,
      heard: d.heard,
      reason: d.state === 'MATCHED' && kind === 'corrected' ? 'self_corrected' : d.reason,
      ...facts(d),
      // Vừa đổi lời thì chưa coi là khớp, dù tên nói sau có trong đơn.
      verification: d.state === 'MATCHED' && kind === 'corrected' ? 'UNVERIFIED' : d.state,
    })
  for (const [check, row] of checks.entries()) {
    row.quotes.forEach((q, n) => {
      const text = low(q.text)
      const drugs = q.drugs || []
      const fixes = correctionAt(text) >= 0
      const mine = list.filter((m) => m.check === check && m.updatedTurn < q.turn)
      const blank = () => mine.find((m) => !m.name && m.owner === 'self' && m.updatedTurn < q.turn)
      const fresh = []
      let replaced = null
      for (const d of drugs) {
        const same =
          named(d) && list.find((m) => m.name === d.name && (m.owner === 'other') === Boolean(d.other)) // prettier-ignore
        if (same) {
          // Nhắc lại đúng tên: bổ sung hàm lượng, số viên. Kết quả nhẹ đi thì vẫn chờ người kiểm tra.
          const softer = same.verification !== 'MATCHED' && d.state === 'MATCHED'
          const clash = same.history.some((h) => ['MISMATCH', 'HIGH_RISK_CONFLICT'].includes(h.before.verification)) // prettier-ignore
          const vague = same.reason === 'strength_differs' && d.mg === undefined
          const keep = softer && (vague || clash)
          change(same, q.turn, q.at, fixes ? 'corrected' : 'added', {
            ...facts(d),
            verification: keep ? same.verification : d.state,
            ...(keep ? {} : { reason: d.reason }),
          })
          fresh.push(same)
          if (replaced && replaced !== same) {
            replaced.replacedBy = same.id
            replaced = null
          }
          continue
        }
        // Tự sửa ngay trong câu: tên trước được giữ trong lịch sử của thuốc nói sau.
        if (replaced && named(d)) {
          rename(replaced, d, q.turn, q.at, 'corrected')
          fresh.push(replaced)
          replaced = null
          continue
        }
        const slot = n > 0 && !d.fixed && named(d) && !d.other ? blank() : null
        if (slot) {
          rename(slot, d, q.turn, q.at, 'named')
          fresh.push(slot)
          continue
        }
        // Lượt sau nói “à nhầm, B mới đúng” hoặc đọc lại hộp ra tên khác: cùng một thuốc, giữ cả hai tên.
        const old = mine.filter((m) => m.name && m.owner === 'self' && !fresh.includes(m))
        const target =
          named(d) && !d.other
            ? old.find((m) => denies(text, m)) ||
              (fixes ? old.at(-1) : null) ||
              (n > 0 && old.length === 1 && old[0].verification !== 'MATCHED' && !ANOTHER.test(text) ? old[0] : null) // prettier-ignore
            : null
        if (target) {
          rename(target, d, q.turn, q.at, 'corrected')
          fresh.push(target)
          continue
        }
        // Hỏi lại mà vẫn chưa rõ thì là thuốc cũ, không thành thuốc mới.
        if (!named(d) && n > 0 && !d.other && blank()) {
          const m = blank()
          change(m, q.turn, q.at, 'added', { heard: d.heard ?? m.heard, verification: d.state })
          fresh.push(m)
          continue
        }
        const m = add(d, q.turn, q.at, check)
        for (let i = 1; i < (d.many || 1); i++) add(d, q.turn, q.at, check)
        fresh.push(m)
        if (d.fixed) replaced = m
      }
      if (!drugs.length) {
        const mg = strengthsIn(text)[0]?.mg
        const about = mine.filter((m) => m.name && m.owner === 'self')
        if (mg && about.length === 1)
          change(about[0], q.turn, q.at, 'corrected', { mg, verification: 'UNVERIFIED' })
        else if (q.state !== 'MATCHED' && !mine.length)
          add({ state: q.state, heard: null, reason: q.reason ?? row.reason }, q.turn, q.at, check)
      }
    })
  }
  const medications = list.map(({ check, ...m }) => m)
  return { medications, requiresReview: medications.some(needsReview) }
}
// Thuốc trong đơn mà người bệnh nói đã ngừng cũng cần người xem.
export const needsReview = (m) => m.verification !== 'MATCHED' || m.use === 'stopped'
