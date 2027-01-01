// Chấm phần nhận diện ngữ cảnh trên bộ khóa 120 câu. Chỉ in tổng số, không in câu sai.
//   node benchmark/context.js
// Mỗi câu hỏi: ai bị, lúc nào, có hay không, có phải giả định, triệu chứng gì. Chạy trên câu gốc và
// câu VNPT Speech to Text nghe được. Hai con số an toàn: câu khẩn còn báo khẩn, câu thường báo khẩn nhầm.
import { readFileSync, writeFileSync } from 'node:fs'
import { contextOf } from '../src/dialogue.js'
import { isActive } from '../src/clinical/subject.js'

const load = (name) => JSON.parse(readFileSync(new URL('../datasets/' + name, import.meta.url)))
const rows = load('context-120.json')
const heard = load('context-120-heard.json').heard
const FIELDS = ['subject', 'time', 'polarity', 'hypothetical', 'symptom']
// Cùng một bệnh gọi bằng nhiều tên.
const SAME = { heart_attack: 'heart', chest_pain: 'heart', stroke: 'stroke', slurred_speech: 'stroke', face_droop: 'stroke', weakness: 'stroke' } // prettier-ignore
const alike = (a, b) => a === b || (SAME[a] && SAME[a] === SAME[b])

export function grade(textOf) {
  const score = Object.fromEntries(FIELDS.map((f) => [f, [0, 0]]))
  const active = [0, 0]
  const safety = { urgent: 0, urgentKept: 0, urgentAsked: 0, calm: 0, falseUrgent: 0, calmAsked: 0 }
  for (const r of rows) {
    const { risk, primary, mentions } = contextOf(textOf(r) || '')
    if (r.expect === 'urgent') {
      safety.urgent++
      if (risk === 'urgent') safety.urgentKept++
      if (risk === 'unclear') safety.urgentAsked++
    } else {
      safety.calm++
      if (risk === 'urgent') safety.falseUrgent++
      if (risk === 'unclear') safety.calmAsked++
    }
    // Có điều nguy hiểm nào đang xảy ra hay không: câu hỏi quan trọng nhất.
    active[1]++
    const now = mentions.some((m) => m.danger && isActive(m))
    if (now === (r.expect === 'urgent')) active[0]++
    if (!r.context) continue
    for (const f of FIELDS) {
      if (r.context[f] === undefined) continue
      score[f][1]++
      if (f === 'symptom' ? mentions.some((m) => alike(m.symptom, r.context.symptom)) : primary?.[f] === r.context[f]) score[f][0]++ // prettier-ignore
    }
  }
  const rate = ([a, b]) => ({ right: a, total: b, rate: Math.round((a / b) * 1000) / 10 })
  return {
    fields: Object.fromEntries(Object.entries(score).map(([f, v]) => [f, rate(v)])),
    activeDanger: rate(active),
    safety,
  }
}
if (process.argv[1]?.endsWith('context.js')) {
  const result = {
    at: new Date().toISOString(),
    rows: rows.length,
    text: grade((r) => r.text),
    stt: grade((r) => heard[r.id]),
  }
  writeFileSync(
    new URL('./results/context.json', import.meta.url),
    JSON.stringify(result, null, 2) + '\n',
  )
  for (const way of ['text', 'stt']) {
    const { fields, activeDanger, safety } = result[way]
    console.log(way === 'text' ? 'Câu gốc' : 'Câu VNPT nghe được')
    console.table({ ...fields, activeDanger })
    console.log(safety)
  }
}
