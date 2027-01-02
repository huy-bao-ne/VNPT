// Phân tích chi tiết kết quả đã đo: npm run benchmark:analysis
// Ghi ANALYSIS.md, results/analysis.json và intents.csv. Chỉ in tổng số theo nhãn, vùng miền và loại
// lỗi, không in câu nào của các bộ kiểm thử.
// Ba nhóm số được tách riêng: SmartBot một mình (API thật), cả CareLoop (mã thật, nhãn SmartBot đã
// lưu), và tải nhiều cuộc gọi (VNPT mô phỏng).
import { writeFileSync } from 'node:fs'
import { hearing } from '../src/quality/grade.js'
import { screen } from '../src/dialogue.js'
import { firstTurn, interval, livePath, scoreSet } from './compare.js'
import { CONTEXT, FRESH, HOLDOUT, INTENTS, LOCKED, SETS, contextSamples, freshSamples, holdoutSamples, lockedSamples, readResult, samples } from './lib.js' // prettier-ignore

const REGION = { north: 'Bắc', central: 'Trung', south: 'Nam' }
const NAMES = { ...SETS, ...FRESH, ...LOCKED, ...CONTEXT, ...HOLDOUT }
const pairOf = { field: 'field_stt', fresh: 'fresh_stt', urgent: 'urgent_stt', context: 'context_stt', holdout: 'holdout_stt' } // prettier-ignore
const VERSIONS = [
  ['smartbot-before', '344 câu'],
  ['smartbot-163', '554 câu'],
  ['smartbot-164', '1.754 câu'],
  ['smartbot-165', '2.754 câu'],
  ['smartbot', '5.754 câu'],
]
const recallOf = (x) => (x.of ? (x.of - x.count) / x.of : null)

export async function analyse() {
  const rows = [
    ...samples(),
    ...freshSamples(),
    ...lockedSamples(),
    ...contextSamples(),
    ...holdoutSamples(),
  ]
  const bySet = Map.groupBy(rows, (r) => r.set)
  const now = readResult('smartbot')
  // Bộ ngữ cảnh chỉ có đáp án khẩn hay không khẩn, nên không tính độ chính xác từng nhãn.
  const labelled = [...bySet.keys()].filter((s) => !s.startsWith('context'))
  const versions = VERSIONS.flatMap(([file, name]) => {
    const result = readResult(file)
    if (!result) return []
    const sets = {}
    for (const set of labelled) {
      const s = scoreSet(bySet.get(set), result)
      if (s.missing) continue
      sets[set] = { total: s.total, accuracy: s.accuracy, interval: s.interval, macroF1: s.macroF1, urgentRecall: recallOf(s.missedUrgent), missedUrgent: s.missedUrgent, falseUrgent: s.falseUrgent, none: s.none, latency: s.latency, region: s.region, byLabel: s.byLabel, matrix: s.matrix } // prettier-ignore
    }
    return [{ file, name, sets }]
  })
  // Cả CareLoop: luật, ngữ cảnh, SmartBot và bước hỏi lại, sau đúng một lượt nói.
  const system = Object.fromEntries(
    await Promise.all(
      [...bySet].map(async ([set, list]) => {
        const [live, first] = await Promise.all([livePath(list, now), firstTurn(list, now)])
        return [set, { ...live, first }]
      }),
    ),
  )
  // Lỗi Speech to Text: cùng một câu, chữ gốc đúng mà câu nghe được sai.
  const speech = Object.fromEntries(
    Object.entries(pairOf).map(([text, stt]) => {
      const typed = new Map(bySet.get(text).map((r) => [r.id, r]))
      const pairs = bySet.get(stt).map((r) => ({ ...r, text: typed.get(r.id).answer, heard: r.answer })) // prettier-ignore
      const part = (list) => ({
        ...hearing(list),
        blank: list.filter((r) => !r.heard).length,
        urgent: list.filter((r) => r.intent === 'urgent').length,
        // Dấu hiệu khẩn luật bắt được trên chữ gốc nhưng mất khi đi qua Speech to Text.
        lostUrgent: list.filter(
          (r) => r.intent === 'urgent' && screen(r.text) === 'urgent' && screen(r.heard || '') !== 'urgent',
        ).length, // prettier-ignore
      })
      return [stt, { ...part(pairs), region: Object.fromEntries(Object.keys(REGION).map((k) => [k, part(pairs.filter((r) => r.region === k))])) }] // prettier-ignore
    }),
  )
  const load = readResult('load')
  return { at: new Date().toISOString(), versions, system, speech, load }
}

const pct = (x) => (x == null ? '—' : (x * 100).toFixed(1).replace('.', ',') + '%')
const ms = (x) => (x == null ? '—' : Math.round(x).toLocaleString('vi-VN') + ' ms')
const table = (head, rows) =>
  [head, head.map((_, i) => (i ? '---:' : '---')), ...rows].map((r) => `| ${r.join(' | ')} |`).join('\n') // prettier-ignore
const of = (x) => `${x.count}/${x.of}`

export function report(d) {
  const now = d.versions.at(-1)
  const was = d.versions.at(-2)
  const out = [
    '# Phân tích chi tiết',
    `Tạo bằng \`npm run benchmark:analysis\`, ngày ${new Date(d.at).toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}. Mọi câu qua Speech to Text là giọng máy VNPT đọc, có tiếng ồn giả lập. Chưa có giọng người thật.`,
    '## 1. SmartBot một mình (API VNPT thật)',
    table(
      ['Bộ câu', 'Số câu', ...d.versions.map((v) => v.name + ', Accuracy'), 'Macro F1, bản mới', 'Nhận ra câu khẩn', 'Báo khẩn nhầm', 'P95'], // prettier-ignore
      Object.entries(now.sets).map(([set, s]) => [NAMES[set], s.total, ...d.versions.map((v) => pct(v.sets[set]?.accuracy)), pct(s.macroF1), `${pct(s.urgentRecall)} (${s.missedUrgent.of - s.missedUrgent.count}/${s.missedUrgent.of})`, of(s.falseUrgent), ms(s.latency.p95)]), // prettier-ignore
    ),
    'Dấu — là bản đó chưa đo trên bộ này. Bản cũ không còn trên console nên không đo lại được.',
    '## 2. Từng ý định',
  ]
  for (const set of ['field_stt', 'holdout', 'holdout_stt']) {
    const s = now.sets[set]
    if (!s) continue
    const old = was?.sets[set]
    out.push(
      `**${NAMES[set]}**`,
      table(
        ['Nhãn', 'Số câu', 'Precision', 'Recall', 'F1', ...(old ? ['F1 bản 1.754 câu'] : [])],
        INTENTS.filter((k) => s.byLabel[k].count).map((k) => [k, s.byLabel[k].count, pct(s.byLabel[k].precision), pct(s.byLabel[k].recall), pct(s.byLabel[k].f1), ...(old ? [pct(old.byLabel[k].f1)] : [])]), // prettier-ignore
      ),
    )
  }
  out.push(
    '## 3. Theo vùng miền',
    table(
      ['Bộ câu', ...Object.values(REGION).map((r) => `Accuracy, ${r}`), ...Object.values(REGION).map((r) => `WER, ${r}`)], // prettier-ignore
      Object.entries(now.sets).map(([set, s]) => [NAMES[set], ...Object.keys(REGION).map((k) => pct(s.region[k])), ...Object.keys(REGION).map((k) => pct(d.speech[set]?.region[k].wer))]), // prettier-ignore
    ),
    '## 4. Lỗi Speech to Text',
    'WER là tỷ lệ chữ nghe sai, CER là tỷ lệ ký tự nghe sai. Cột cuối là câu khẩn mà luật bắt được trên chữ gốc nhưng không còn bắt được sau khi nghe.',
    table(
      ['Bộ câu', 'Số câu', 'WER', 'CER', 'Không nghe ra chữ nào', 'Câu khẩn', 'Mất dấu hiệu khẩn'],
      Object.entries(d.speech).map(([set, s]) => [NAMES[set], s.count, pct(s.wer), pct(s.cer), s.blank, s.urgent, s.lostUrgent]), // prettier-ignore
    ),
    '## 5. Cả hệ thống CareLoop sau một lượt nói',
    'Mã thật của cuộc gọi: chuẩn hóa lời nói, ngữ cảnh, luật khẩn, SmartBot, rồi hỏi lại. “Đang hỏi lại” là chưa mở ca nhưng đã hỏi thẳng có đang nguy hiểm không. Nếu cuộc gọi dừng ở đó thì hệ thống tự mở ca cho bác sĩ.',
    table(
      ['Bộ câu', 'Câu khẩn', 'Mở ca khẩn ngay', 'Ca ưu tiên, hỏi lại ngay', 'Ca ưu tiên', 'Đang hỏi lại', 'Bỏ qua hẳn', 'Câu thường bị báo khẩn'], // prettier-ignore
      Object.entries(d.system).map(([set, x]) => [NAMES[set], x.urgent, x.first.urgent.now, x.first.urgent.ask, x.first.urgent.later, x.first.urgent.asking, x.first.urgent.none, `${x.first.other.now}/${x.total - x.urgent}`]), // prettier-ignore
    ),
  )
  if (d.load) {
    out.push(
      '## 6. Thời gian từng thành phần (VNPT mô phỏng)',
      'Độ trễ của VNPT trong phần này là số giả lập theo các lần đo thật, chỉ để xem máy chủ CareLoop chịu tải ra sao.',
      table(
        ['Cuộc cùng lúc', 'Speech to Text, P50 / P95', 'Xử lý lượt nói, P50 / P95', 'Text to Speech, P50 / P95', 'Tổng, P50 / P95', 'Lỗi'], // prettier-ignore
        d.load.rows.map((r) => [r.users, ...['stt', 'turn', 'tts', 'total'].map((k) => `${ms(r.ms[k].p50)} / ${ms(r.ms[k].p95)}`), pct(r.errorRate)]), // prettier-ignore
      ),
    )
  }
  return out.join('\n\n') + '\n'
}
export function csv(d) {
  const lines = ['ban,bo_du_lieu,nhan,so_cau,precision,recall,f1']
  for (const v of d.versions)
    for (const [set, s] of Object.entries(v.sets))
      for (const k of INTENTS)
        if (s.byLabel[k].count)
          lines.push([v.file, set, k, s.byLabel[k].count, ...['precision', 'recall', 'f1'].map((m) => s.byLabel[k][m].toFixed(4))].join(',')) // prettier-ignore
  return '\uFEFF' + lines.join('\n') + '\n'
}

if (import.meta.main) {
  const d = await analyse()
  const at = (name) => new URL(name, import.meta.url)
  const { load, ...kept } = d
  writeFileSync(at('./results/analysis.json'), JSON.stringify(kept, null, 1) + '\n')
  writeFileSync(at('./intents.csv'), csv(d))
  writeFileSync(at('./ANALYSIS.md'), report(d))
  console.log(report(d))
}
