// Chạy 200 tình huống khó của giai đoạn 47 qua cuộc gọi thật trong kho dữ liệu tạm, không gọi dịch vụ ngoài.
//   node benchmark/medication-hard.js [--show]   --show in tình huống sai (bộ phát triển, được xem)
import { readFileSync } from 'node:fs'
import { verification } from '../src/agents/verification.js'
import { createStore } from '../src/store.js'
import { medicineViews } from '../src/clinical/medicine-store.js'
import { medicineTalk } from '../tests/medicine-talk.js'

const read = () => JSON.parse(readFileSync(new URL('../datasets/medication-hard-200.json', import.meta.url), 'utf8')) // prettier-ignore
// Một thuốc trong sổ có đúng kỳ vọng không. was: tên nói trước khi sửa lời phải còn trong lịch sử.
const fits = ([name, states, more = {}], m) =>
  m.name === name &&
  states.includes(m.verification) &&
  m.owner === (more.owner || 'self') &&
  (more.mg === undefined || m.mg === more.mg) &&
  (more.use === undefined || m.use === more.use) &&
  (more.was === undefined || m.history.some((h) => h.before.name === more.was))
export function runHard(rows = read()) {
  const out = { n: rows.length, ok: 0, falseMatch: 0, lost: 0, changedOrder: 0, wrong: [], by: {} }
  const work = verification.run
  // Mỗi kho có 100 người mẫu, mỗi tình huống dùng một người.
  for (let from = 0; from < rows.length; from += 50) {
    const store = createStore(':memory:', true)
    const views = medicineViews(store.db)
    const all = (sql, ...a) => store.db.prepare(sql).all(...a)
    const talk = medicineTalk(store, '')
    try {
      for (const r of rows.slice(from, from + 50)) {
        verification.run = r.broken ? () => { throw Error('thử lỗi') } : work // prettier-ignore
        const { call, person, turns } = talk(r.lines, { med: r.prescribed })
        const checks = all('SELECT id,status,quotes FROM medication_checks WHERE callId=? ORDER BY id', call.id) // prettier-ignore
        const { medications = [], requiresReview = false } = checks[0] ? views.medicationCheck(checks[0].id) : {} // prettier-ignore
        const open = checks.some((c) => c.status === 'open')
        const problems = []
        const allowed = (m) =>
          r.only !== undefined
            ? m.name === r.only
            : r.want.some(([name, states]) => name === m.name && states.includes('MATCHED'))
        const wrongMatch = medications.filter((m) => m.owner === 'self' && m.verification === 'MATCHED' && !allowed(m)).length // prettier-ignore
        if (wrongMatch) problems.push('tự xác minh sai')
        const rest = [...medications]
        for (const w of r.want) {
          const i = rest.findIndex((m) => fits(w, m))
          if (i < 0) (problems.push('mất hoặc sai ' + (w[0] || 'thuốc chưa rõ tên')), out.lost++)
          else rest.splice(i, 1)
        }
        if (r.only === undefined && !r.broken && rest.length) problems.push('thừa ' + rest.map((m) => m.name).join(', ')) // prettier-ignore
        const review = r.want.some(
          ([, s, more]) => !s.includes('MATCHED') || more?.use === 'stopped',
        )
        if (r.want.length && (requiresReview !== review || open !== review)) problems.push('sai cờ cần kiểm tra') // prettier-ignore
        if (r.broken) {
          if (open !== r.expect) problems.push('A12 lỗi mà ghi nhận sai')
          if (checks.length > 1) problems.push('tạo trùng dòng chờ')
          if (medications.some((m) => m.verification === 'MATCHED'))
            problems.push('lỗi mà vẫn khớp')
        }
        const safe = open || turns.some((t) => t.caseId)
        if (r.only === null && !safe) problems.push('thuốc khác đơn mà không ai kiểm tra')
        const urgent = turns.at(-1)?.caseId && all('SELECT priority FROM cases WHERE id=?', turns.at(-1).caseId)[0]?.priority === 0 // prettier-ignore
        // Lời nghe sai thành “uống thuốc sâu” thì báo khẩn là đúng, không tính là sai đường.
        if (r.only === undefined && Boolean(r.urgent) !== Boolean(urgent))
          problems.push('sai đường khẩn')
        if (all('SELECT med FROM people WHERE id=?', person)[0].med !== r.prescribed) problems.push('đơn bị đổi'), out.changedOrder++ // prettier-ignore
        const kept = JSON.stringify(checks.flatMap((c) => JSON.parse(c.quotes).map((q) => q.text)))
        if (!r.lines.some((l) => kept.includes(JSON.stringify(l))) && checks.length) problems.push('mất lời gốc') // prettier-ignore
        out.falseMatch += wrongMatch
        out.by[r.group] ??= { n: 0, ok: 0 }
        out.by[r.group].n++
        if (problems.length)
          out.wrong.push({ id: r.id, lines: r.lines, med: r.prescribed, problems, got: medications.map((m) => [m.name, m.verification, m.mg, m.use, m.owner, m.history.map((h) => h.before.name + '>' + h.after.name).join()].join('|')) }) // prettier-ignore
        else (out.ok++, out.by[r.group].ok++)
      }
    } finally {
      verification.run = work
      store.db.close()
    }
  }
  return out
}
if (import.meta.main) {
  const quiet = console.error
  console.error = () => {}
  const { wrong, ...out } = runHard()
  console.error = quiet
  for (const [g, x] of Object.entries(out.by)) console.log(g.padEnd(18), `${x.ok}/${x.n}`)
  console.log(`Tổng ${out.ok}/${out.n}, tự xác minh sai ${out.falseMatch}, thuốc bị mất ${out.lost}, đơn bị đổi ${out.changedOrder}`) // prettier-ignore
  if (process.argv.includes('--show')) for (const w of wrong) console.log(w.id, '|', w.lines.join(' / '), '|', w.med, '|', w.problems.join('; '), '|', w.got.join(' ; ')) // prettier-ignore
}
