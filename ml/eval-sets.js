// Gom các bộ kiểm tra về một dạng để mọi mô hình chấm trên đúng cùng các câu: node ml/eval-sets.js
// Hai bộ 300 câu gán câu hỏi theo nhóm nhãn, nên có thêm bản không kèm câu hỏi để điểm không bị cao giả.
import { readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { tests } from './build-dataset.js'

const load = (name) => JSON.parse(readFileSync(new URL(name, import.meta.url), 'utf8'))
export const SETS = {
  dev: 'Tập dò (chọn tham số)',
  intent: 'Bộ kiểm tra mới, kèm câu hỏi',
  field: 'Bộ thực địa, câu chữ',
  field_plain: 'Bộ thực địa, không kèm câu hỏi',
  field_stt: 'Bộ thực địa, chữ VNPT nghe được',
  voice: 'Bộ kiểm tra cũ, câu chữ',
  voice_stt: 'Bộ kiểm tra cũ, chữ VNPT nghe được',
}
export function evalSets() {
  const { intent, voice, field } = tests()
  const runs = load('../datasets/quality-runs.json').runs
  const asked = (list, set, blank) =>
    list.map((r) => ({
      set,
      id: r.id,
      question: blank ? '' : r.question,
      answer: r.text,
      intent: r.expect,
      region: r.region,
    }))
  const heard = (list, set, name) => {
    const text = new Map(runs.find((r) => r.id === name).rows.map((r) => [r.id, r.heard]))
    return asked(list, set)
      .filter((r) => text.has(r.id))
      .map((r) => ({ ...r, answer: text.get(r.id) || '' }))
  }
  return [
    ...load('./corpus/intent-train.json')
      .filter((r) => r.split === 'dev')
      .map(({ id, question, answer, intent, region }) => ({ set: 'dev', id, question, answer, intent, region })), // prettier-ignore
    ...intent.map((r) => ({ set: 'intent', ...r })),
    ...asked(field, 'field'),
    ...asked(field, 'field_plain', true),
    ...heard(field, 'field_stt', 'field-machine'),
    ...asked(voice, 'voice'),
    ...heard(voice, 'voice_stt', 'test-machine'),
  ]
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const rows = evalSets()
  writeFileSync(
    new URL('./corpus/eval-sets.json', import.meta.url),
    JSON.stringify(rows, null, 1) + '\n',
  )
  console.log(
    Object.fromEntries([...Map.groupBy(rows, (r) => r.set)].map(([k, v]) => [k, v.length])),
  )
}
