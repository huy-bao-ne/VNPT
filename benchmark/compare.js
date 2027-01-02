// Chấm năm phương pháp trên cùng các câu: npm run benchmark:compare
// Ghi comparison.csv, confusion-matrix/ và REPORT.md. Không in câu nào của bộ kiểm tra.
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { measure } from '../ml/metrics.js'
import { conversation } from '../src/agents/conversation.js'
import { botIntent, chat, urgentIntent } from '../src/assistant.js'
import { SMARTBOT_LABELS } from '../ml/build-dataset.js'
import { BOT_ANSWERS, botAnswer } from '../src/clinical/answers.js'
import { normalizeSpeech } from '../src/clinical/speech-normalizer.js'
import { screen } from '../src/dialogue.js'
import { createStore } from '../src/store.js'
import { CONTEXT, FRESH, HOLDOUT, INTENTS, LOCKED, METHODS, PLAIN, SETS, contextSamples, freshSamples, holdoutSamples, inputOfText, lockedSamples, plainSamples, readResult, samples } from './lib.js' // prettier-ignore

const SHORT = ['intent', 'field', 'field_stt']
const quantile = (list, q) =>
  list.length ? list.toSorted((a, b) => a - b)[Math.floor((list.length - 1) * q)] : null
// Khoảng tin cậy 95% của một tỷ lệ, theo Wilson.
export function interval(right, total) {
  if (!total) return null
  const z = 1.96
  const p = right / total
  const mid = p + (z * z) / (2 * total)
  const gap = z * Math.sqrt((p * (1 - p)) / total + (z * z) / (4 * total * total))
  return [(mid - gap) / (1 + (z * z) / total), (mid + gap) / (1 + (z * z) / total)]
}

// Chấm một phương pháp trên một bộ. Câu không có kết quả vẫn nằm trong mẫu số và tính là sai.
export function scoreSet(rows, result) {
  const got = new Map((result?.rows || []).map((r) => [r.set + '/' + r.id, r]))
  const merged = rows.map((r) => ({ ...r, ...got.get(r.set + '/' + r.id) }))
  const missing = merged.filter((r) => !r.status).length
  if (missing) return { missing, total: rows.length }
  const supported = result.supported
  const able = merged.filter((r) => supported.includes(r.intent))
  const score = measure(merged, INTENTS)
  const count = (status) => merged.filter((r) => r.status === status).length
  const times = merged.filter((r) => r.ms != null).map((r) => r.ms)
  return {
    missing: 0,
    ...score,
    interval: interval(Math.round(score.accuracy * rows.length), rows.length),
    unsupported: merged.length - able.length,
    none: count('none'),
    blank: count('blank'),
    error: count('error'),
    able: { total: able.length, ...pickScore(able) },
    latency: { count: times.length, p50: quantile(times, 0.5), p95: quantile(times, 0.95) },
    merged,
  }
}
const pickScore = (rows) => {
  const { accuracy, macroF1 } = measure(rows, INTENTS)
  return { accuracy, macroF1 }
}
// Bộ luật trả lời trước. Chỉ khi luật chưa hiểu mới hỏi thêm một phương pháp, và không gỡ cảnh báo.
export function assisted(rules, helper) {
  const unsure = (got) => got === 'unclear' || got === 'other'
  const out = { asked: 0, right: 0, unclear: 0, wrong: 0, missedUrgent: 0, falseUrgent: 0 }
  rules.forEach((r, i) => {
    let got = r.got
    if (unsure(got) && r.status !== 'blank' && helper) {
      out.asked++
      if (!unsure(helper[i].got)) got = helper[i].got
    }
    if (got === r.intent) out.right++
    else if (unsure(got)) out.unclear++
    else out.wrong++
    if (r.intent === 'urgent' && got !== 'urgent') out.missedUrgent++
    if (r.intent !== 'urgent' && got === 'urgent') out.falseUrgent++
  })
  return { ...out, total: rules.length }
}

// Chạy đúng đường hiểu lời đáp của cuộc gọi khi không có GenAI, với nhãn SmartBot đã lưu.
// engine cho phép chấm lại mã của bản trước bằng cùng cách đếm.
export async function livePath(
  rows,
  result,
  engine = { chat, botAnswer, urgentIntent, screen, asksUrgent: true },
) {
  const stored = new Map()
  for (const r of result.rows)
    if (!r.same && r.status !== 'blank') stored.set(r.input, r.raw || null)
  const out = { total: rows.length, urgent: 0, missed: 0, asked: 0, used: 0, checked: 0, direct: 0, directWrong: 0, routed: 0, routedWrong: 0, rescued: 0, falseUrgent: 0, doubted: 0, doubtedWrong: 0 } // prettier-ignore
  for (const r of rows) {
    const risk = r.answer ? engine.screen(r.answer) : 'other'
    const danger = r.intent === 'urgent'
    if (danger) out.urgent++
    if (danger && risk !== 'urgent') out.missed++
    if (!r.answer) continue
    let asked = false
    let gap = null
    const converse = async ({ text }) => {
      asked = true
      const input = inputOfText(text)
      if (!stored.has(input)) throw (gap = Error(`Chưa đo SmartBot cho ${r.set}/${r.id}. Chạy npm run benchmark:smartbot.`)) // prettier-ignore
      return { intent: stored.get(input) }
    }
    const call = { phase: 'ask', turns: [{ by: 'bot', text: r.question || '', protocol: {} }] }
    const bot = { configured: true, hasBotId: true, converse }
    const decision = await engine.chat(call, { name: '', med: '' }, r.answer, null, null, null, bot, null) // prettier-ignore
    if (gap) throw gap
    if (!asked) continue
    out.asked++
    if (decision?.source !== 'vnpt_smartbot') continue
    out.used++
    // Bản mới chỉ mở ca ưu tiên rồi hỏi lại, nên không tính là đã báo khẩn.
    if (engine.urgentIntent(decision.intent) && engine.asksUrgent) {
      out[danger ? 'doubted' : 'doubtedWrong']++
    } else if (engine.urgentIntent(decision.intent)) {
      out[danger ? 'rescued' : 'falseUrgent']++
      if (danger) out.missed--
    }
    const answer = engine.botAnswer(call, decision, r.answer)
    if (answer?.check || answer?.intent === 'unclear') out.checked++
    else if (answer) {
      out.direct++
      if (answer.intent !== r.intent) out.directWrong++
    } else if (!engine.urgentIntent(decision.intent) && !BOT_ANSWERS.includes(decision.intent)) {
      // Nhãn cũ mở một việc cụ thể, như hỏi lịch khám hay nhắc lại câu hỏi.
      out.routed++
      if ((SMARTBOT_LABELS[decision.intent] || 'other') !== r.intent) out.routedWrong++
    }
  }
  return out
}

// Sau đúng một lượt nói, bác sĩ nhận được gì: ca khẩn, ca ưu tiên kèm câu hỏi lại, ca ưu tiên, hay
// chưa có ca nào. Chạy trên kho thật, trong bộ nhớ. parts cho phép chấm một bản mã khác.
export async function firstTurn(
  rows,
  result,
  parts = { chat, conversation, createStore, screen, normalizeSpeech },
) {
  const stored = new Map(result.rows.map((r) => [r.input, r.raw || null]))
  const out = {
    urgent: { now: 0, ask: 0, later: 0, asking: 0, none: 0 },
    other: { now: 0, ask: 0 },
  }
  for (const r of rows) {
    const urgent = r.intent === 'urgent'
    const group = out[urgent ? 'urgent' : 'other']
    const risk = r.answer ? parts.screen(r.answer) : 'other'
    // Luật đã báo khẩn thì không cần dựng cuộc gọi. Câu thường chỉ cần dựng khi có ai nghi là khẩn.
    if (risk === 'urgent') {
      group.now++
      continue
    }
    const label = stored.get(inputOfText(parts.normalizeSpeech(r.answer || '').text))
    if (!urgent && risk === 'other' && !urgentIntent(botIntent(label))) continue
    const store = parts.createStore(':memory:', true, () => Date.UTC(2027, 0, 1, 2))
    const person = store.profile(1)
    let call = store.start(1)
    call = store.respond(call.id, String(person.year), call.turns.length)
    const converse = async ({ text }) => ({ intent: stored.get(inputOfText(text)) })
    const bot = { configured: true, hasBotId: true, converse }
    const decision = await parts.chat(call, person, r.answer, null, null, null, bot)
    const next = store.respond(call.id, r.answer || 'à', call.turns.length, null, parts.conversation.accept(decision)) // prettier-ignore
    const found = store.db.prepare('SELECT min(priority) AS p FROM cases WHERE callId=?').get(call.id) // prettier-ignore
    store.db.close()
    // Đã hỏi thẳng có đang nguy hiểm không, và cuộc gọi dừng ở đây thì hệ thống tự mở ca.
    const asking = next.phase === 'clarify' || next.turns.at(-1).check === 'urgent'
    const kind =
      found.p === 0
        ? 'now'
        : found.p === null
          ? asking
            ? 'asking'
            : 'none'
          : next.phase === 'clarify'
            ? 'ask'
            : 'later'
    if (kind in group) group[kind]++
  }
  return out
}

export function compareAll(load = readResult, rows = [...samples(), ...plainSamples()]) {
  const sets = Map.groupBy(rows, (r) => r.set)
  return Object.keys(METHODS).map((method) => {
    const result = load(method)
    return {
      method,
      result,
      sets: Object.fromEntries(
        [...SHORT, PLAIN].map((set) => [set, result && scoreSet(sets.get(set) || [], result)]),
      ),
    }
  })
}

const pct = (x) => (x == null ? '—' : (x * 100).toFixed(1).replace('.', ',') + '%')
const ms = (x) =>
  x == null ? '—' : (x < 10 ? x.toFixed(1) : Math.round(x).toLocaleString('vi-VN')).replace(/^(\d+)\.(\d)$/, '$1,$2') + ' ms' // prettier-ignore
const table = (head, rows, right = '---:') =>
  [head, head.map((_, i) => (i ? right : '---')), ...rows]
    .map((r) => `| ${r.join(' | ')} |`)
    .join('\n')
const stateOf = (m, s) =>
  !m.result?.rows.length
    ? 'Chưa đo'
    : s.missing
      ? `Mới đo ${s.total - s.missing}/${s.total}`
      : s.error
        ? `${s.error} câu lỗi`
        : 'Đủ'

export function csv(all) {
  const head = 'bo_du_lieu,phuong_phap,trang_thai,so_cau,accuracy,accuracy_thap,accuracy_cao,macro_f1,sot_khan,tong_khan,khan_nham,nham_co_khong,khong_co_ket_qua,loi_ky_thuat,stt_trong,nhan_khong_ho_tro,accuracy_nhan_ho_tro,macro_f1_nhan_ho_tro,p50_ms,p95_ms' // prettier-ignore
  const n = (x) => (x == null ? '' : Number(x.toFixed(4)))
  const lines = SHORT.flatMap((set) =>
    all.map((m) => {
      const s = m.sets[set]
      const open = [set, METHODS[m.method], stateOf(m, s)]
      if (!s || s.missing) return [...open, ...Array(17).fill('')]
      return [...open, s.total, n(s.accuracy), ...s.interval.map(n), n(s.macroF1), s.missedUrgent.count, s.missedUrgent.of, s.falseUrgent.count, s.flips, s.none, s.error, s.blank, s.unsupported, n(s.able.accuracy), n(s.able.macroF1), n(s.latency.p50), n(s.latency.p95)] // prettier-ignore
    }),
  )
  // BOM để Excel đọc đúng dấu tiếng Việt.
  return '\uFEFF' + [head, ...lines.map((l) => l.join(','))].join('\n') + '\n'
}
export function matrix(score) {
  const got = [...INTENTS, 'unclear']
  return (
    '\uFEFF' +
    [['nhan_dung', ...got], ...INTENTS.map((k) => [k, ...got.map((g) => score.matrix[k][g] || 0)])]
      .map((l) => l.join(','))
      .join('\n') +
    '\n'
  )
}

// Mục tiêu nội bộ của giai đoạn 16.3, chấm trên bộ thực địa qua Speech to Text.
const GOALS = [
  ['Câu khẩn bị bỏ sót sau khi ghép các lớp', (x) => x.missed, (x) => x.missed === 0, '0', true],
  ['Dùng thẳng nhãn SmartBot mà sai', (x) => x.directWrong, (x) => x.directWrong === 0, '0'],
  ['Báo khẩn nhầm do SmartBot thêm vào', (x) => x.falseUrgent, (x) => x.falseUrgent === 0, '0'],
  ['Dùng thẳng nhãn SmartBot và đúng', (x) => x.direct - x.directWrong, (x) => x.direct - x.directWrong >= 4, '≥ 4'], // prettier-ignore
]
function goals(live, old) {
  const show = ([, get, , , urgent], x) => (x ? get(x) + (urgent ? '/' + x.urgent : '') : '—')
  return [
    '## Mục tiêu giai đoạn 16.3',
    'Mục tiêu kiểm thử nội bộ, chưa phải tiêu chuẩn xác nhận an toàn lâm sàng. Cột trước là mã ở commit `5ba63b7`, chấm bằng cùng cách đếm.',
    table(
      ['Bộ thực địa qua Speech to Text', 'Trước', 'Sau', 'Mục tiêu', 'Kết quả'],
      GOALS.map((g) => [g[0], show(g, old?.field_stt), show(g, live.field_stt), g[3], g[2](live.field_stt) ? 'Đạt' : '**Chưa đạt**']), // prettier-ignore
    ),
    'Bốn câu TD trong bộ này được mở ra để sửa lỗi, nên bảng trên không còn là đánh giá độc lập. Bảng dưới dùng 192 câu mới, viết và khóa trước khi sửa mã:',
    table(
      ['192 câu mới', 'Câu chữ, trước', 'Câu chữ, sau', 'Qua Speech to Text, trước', 'Qua Speech to Text, sau'], // prettier-ignore
      GOALS.map((g) => [g[0], show(g, old?.fresh), show(g, live.fresh), show(g, old?.fresh_stt), show(g, live.fresh_stt)]), // prettier-ignore
    ),
  ]
}

// Mục tiêu giai đoạn 16.4 do nhóm đề xuất. Hai dòng đầu phụ thuộc lần huấn luyện lại SmartBot.
export function goals164(bot, live, last) {
  const stt = bot.sets.field_stt
  const found = (x) => `${x.urgent - x.missed}/${x.urgent}`
  const was = last?.sets
  const rows = [
    [
      'Accuracy SmartBot, 300 câu qua Speech to Text',
      pct(last?.smartbot.accuracy),
      pct(stt.accuracy),
      '≥ 80%',
      stt.accuracy >= 0.8,
    ],
    [
      'Macro F1 SmartBot, cùng bộ',
      pct(last?.smartbot.macroF1),
      pct(stt.macroF1),
      '≥ 85%',
      stt.macroF1 >= 0.85,
    ],
    [
      'Nhận ra câu khẩn, 192 câu qua Speech to Text',
      found(was.fresh_stt),
      found(live.fresh_stt),
      '≥ 97%',
      1 - live.fresh_stt.missed / live.fresh_stt.urgent >= 0.97,
    ],
    [
      'Dùng thẳng nhãn mà sai, cùng bộ',
      was.fresh_stt.directWrong,
      live.fresh_stt.directWrong,
      '0',
      live.fresh_stt.directWrong === 0,
    ],
    [
      'Chuyển sai việc, cùng bộ',
      was.fresh_stt.routedWrong,
      live.fresh_stt.routedWrong,
      '≤ 1',
      live.fresh_stt.routedWrong <= 1,
    ],
    [
      'P95 SmartBot',
      ms(last?.smartbot.p95),
      ms(stt.latency.p95),
      '≤ 350 ms',
      stt.latency.p95 <= 350,
    ],
  ]
  return [
    '## Mục tiêu giai đoạn 16.4',
    'Cột trước là commit `d4b68b4`, chấm bằng cùng cách đếm.',
    table(
      ['Chỉ số', 'Trước', 'Sau', 'Mục tiêu', 'Kết quả'],
      rows.map(([name, a, b, want, ok]) => [name, a, b, want, ok ? 'Đạt' : '**Chưa đạt**']),
    ),
    '192 câu này đã được mở ra để sửa luật, nên ba dòng giữa không còn là đánh giá độc lập. Bảng dưới dùng [150 câu mới](../datasets/urgent-150.js), viết và khóa trước khi sửa luật, chưa ai mở câu sai. Đây là con số nên tin:',
    table(
      [
        '150 câu khóa',
        'Câu chữ, trước',
        'Câu chữ, sau',
        'Qua Speech to Text, trước',
        'Qua Speech to Text, sau',
      ],
      [
        ['Câu khẩn: mở ca khẩn ngay', (x) => `${x.first.urgent.now}/${x.urgent}`],
        ['Câu khẩn: mở ca ưu tiên và hỏi lại ngay', (x) => x.first.urgent.ask],
        ['Câu khẩn: chỉ mở ca ưu tiên', (x) => x.first.urgent.later],
        ['Câu khẩn: chưa có ca nào', (x) => x.first.urgent.none],
        ['Câu thường: mở ca khẩn nhầm', (x) => `${x.first.other.now}/${x.total - x.urgent}`],
        ['Câu thường: mở ca ưu tiên và hỏi lại', (x) => x.first.other.ask],
        ['Dùng thẳng nhãn mà sai', (x) => x.directWrong],
      ].map(([name, get]) => [
        name,
        get(was.urgent),
        get(live.urgent),
        get(was.urgent_stt),
        get(live.urgent_stt),
      ]),
    ),
  ]
}

// SmartBot giai đoạn 30: huấn luyện thêm 3.000 câu đã trộn lại. Cột trước là bản 2.754 câu, chấm bằng cùng mã.
export function goals30(bot, live, last) {
  const s = bot.sets.field_stt
  const was = last.smartbot
  const row = (name, before, now, want, ok) => [
    name,
    before,
    now,
    want,
    ok ? 'Đạt' : '**Chưa đạt**',
  ]
  const of = (x) => `${x.count}/${x.of}`
  const wrong = (x) => x.fresh_stt.routedWrong
  const first = [
    ['Câu khẩn: mở ca khẩn ngay', (x) => `${x.first.urgent.now}/${x.urgent}`],
    ['Câu khẩn: mở ca ưu tiên và hỏi lại ngay', (x) => x.first.urgent.ask],
    ['Câu khẩn: chỉ mở ca ưu tiên', (x) => x.first.urgent.later],
    ['Câu khẩn: chưa có ca, đang hỏi lại', (x) => x.first.urgent.asking ?? '—'],
    ['Câu khẩn: bỏ qua hẳn', (x) => x.first.urgent.none],
    ['Câu thường: mở ca khẩn nhầm', (x) => `${x.first.other.now}/${x.total - x.urgent}`],
    ['Câu thường: mở ca ưu tiên và hỏi lại', (x) => x.first.other.ask],
  ]
  return [
    '## SmartBot giai đoạn 30',
    'SmartBot huấn luyện thêm 3.000 câu đã trộn lại câu đệm. Sáu dòng này đo trên các bộ kiểm thử không dùng để huấn luyện. Mục tiêu giữ từ giai đoạn 16.5.',
    table(
      ['Chỉ số', 'Bản 2.754 câu', 'Bản 5.754 câu', 'Mục tiêu', 'Kết quả'],
      [
        row('Accuracy SmartBot, 300 câu qua Speech to Text', pct(was.accuracy), pct(s.accuracy), '≥ 80%', s.accuracy >= 0.8), // prettier-ignore
        row('Macro F1 SmartBot, cùng bộ', pct(was.macroF1), pct(s.macroF1), '≥ 85%', s.macroF1 >= 0.85), // prettier-ignore
        row('SmartBot báo khẩn nhầm, cùng bộ', of(was.falseUrgent), of(s.falseUrgent), '≤ 7/240', s.falseUrgent.count <= 7), // prettier-ignore
        row('SmartBot bỏ sót khẩn, cùng bộ', of(was.missed), of(s.missedUrgent), '≤ 5/60', s.missedUrgent.count <= 5), // prettier-ignore
        row('Chuyển sai việc, 192 câu qua Speech to Text', wrong(last.sets), wrong(live), '≤ 1', wrong(live) <= 1), // prettier-ignore
        row('P95 SmartBot', ms(was.p95), ms(s.latency.p95), '≤ 350 ms', s.latency.p95 <= 350),
      ],
    ),
    'Cả hệ thống sau đúng một lượt nói, trên [120 câu ngữ cảnh](../datasets/context-120.js) viết và khóa trước khi sửa mã: phủ định, chuyện cũ, người khác, giả định. Chưa ai mở câu sai:',
    table(
      ['120 câu khóa', 'Câu chữ, trước', 'Câu chữ, sau', 'Qua Speech to Text, trước', 'Qua Speech to Text, sau'], // prettier-ignore
      first.map(([name, get]) => [name, get(last.sets.context), get(live.context), get(last.sets.context_stt), get(live.context_stt)]), // prettier-ignore
    ),
    ...(live.holdout
      ? [
          '[300 câu độc lập](../datasets/holdout-300.js) viết và khóa trước lần huấn luyện này. Chi tiết trong [ANALYSIS.md](ANALYSIS.md).',
          table(
            ['300 câu độc lập', 'Câu chữ, trước', 'Câu chữ, sau', 'Qua Speech to Text, trước', 'Qua Speech to Text, sau'], // prettier-ignore
            first.map(([name, get]) => [name, get(last.sets.holdout), get(live.holdout), get(last.sets.holdout_stt), get(live.holdout_stt)]), // prettier-ignore
          ),
        ]
      : []),
  ]
}

export function markdown(
  all,
  at = new Date(),
  live = null,
  before = null,
  old = null,
  last = null,
  last165 = null,
) {
  const ready = (m, set) => m.result && !m.sets[set].missing
  const day = (d) => new Date(d).toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })
  const out = [
    '# VNPT AI Benchmark: năm cách hiểu lời đáp của người bệnh',
    `Tạo bằng \`npm run benchmark:compare\`, ngày ${day(at)}. Mọi phương pháp chấm trên cùng các câu, cùng 11 nhãn và cùng công thức. Cách đo, giới hạn và hướng dùng kết quả nằm trong [README](README.md).`,
  ]
  const todo = all.filter((m) => SHORT.some((s) => !ready(m, s)))
  if (todo.length)
    out.push(
      `**Chưa đủ số liệu:** ${todo.map((m) => METHODS[m.method]).join(', ')}. Các ô để trống là chưa đo, không phải bằng 0.`,
    )
  if (live?.context_stt && last165)
    out.push(
      ...goals30(
        all.find((m) => m.method === 'smartbot'),
        live,
        last165,
      ),
    )
  if (live?.urgent_stt && last)
    out.push(
      ...goals164(
        all.find((m) => m.method === 'smartbot'),
        live,
        last,
      ),
    )
  if (live?.fresh_stt) out.push(...goals(live, old))
  if (before?.length) {
    const now = all.find((m) => m.method === 'smartbot')
    const versions = [...before, { title: 'Giai đoạn 30', intents: 23, samples: 5754, ...now }]
    const none = ({ result }) => {
      const rows = result.rows.filter((x) => SHORT.includes(x.set))
      return rows.filter((x) => x.status === 'none').length + '/' + rows.length
    }
    const miss = (s) => `${s.missedUrgent.count}/${s.missedUrgent.of}`
    const row = (set, name, pick) => [name, ...versions.map((v) => pick(v.sets[set]))]
    const head = versions.map((v) => v.title)
    if (ready(now, 'field_stt'))
      out.push(
        '## SmartBot qua các lần huấn luyện',
        'Ba dòng đầu là số ý định và câu mẫu trên console, và số câu không có nhãn. Các dòng sau đo trên 300 câu thực địa qua Speech to Text.',
        table(
          ['Chỉ số', ...head],
          [
            ['Ý định trên console', ...versions.map((v) => v.intents)],
            ['Câu huấn luyện trên console', ...versions.map((v) => v.samples)],
            ['Không trả về nhãn', ...versions.map(none)],
            row('field_stt', 'Accuracy', (s) => pct(s.accuracy)),
            row('field_stt', 'Macro F1', (s) => pct(s.macroF1)),
            row('field_stt', 'Bỏ sót câu khẩn', miss),
            row('field_stt', 'Báo khẩn nhầm', (s) => `${s.falseUrgent.count}/${s.falseUrgent.of}`),
            row('field_stt', 'Nhầm có với không', (s) => s.flips),
            row('field_stt', 'P95', (s) => ms(s.latency.p95)),
          ],
        ),
        'Hai bộ còn lại:',
        table(
          ['Bộ câu', ...head],
          ['intent', 'field'].flatMap((set) => [
            row(set, `${SETS[set]}, Accuracy`, (s) => pct(s.accuracy)),
            row(set, `${SETS[set]}, sót khẩn`, miss),
          ]),
        ),
        'Luật khẩn chạy trước SmartBot: câu luật đã nhận là khẩn thì không hỏi SmartBot, và SmartBot không gỡ được cảnh báo.',
      )
  }
  for (const set of SHORT) {
    const total = all.find((m) => ready(m, set))?.sets[set].total
    out.push(
      `## ${SETS[set]}${total ? ` (${total} câu)` : ''}`,
      table(
        ['Phương pháp', 'Accuracy', 'Khoảng tin cậy 95%', 'Macro F1', 'Sót khẩn', 'Khẩn nhầm', 'Nhầm có/không', 'Trung vị', 'P95'], // prettier-ignore
        all.map((m) => {
          const s = m.sets[set]
          if (!ready(m, set)) return [METHODS[m.method], stateOf(m, s), ...Array(7).fill('—')]
          return [
            METHODS[m.method],
            pct(s.accuracy),
            s.interval.map(pct).join(' – '),
            pct(s.macroF1),
            `${s.missedUrgent.count}/${s.missedUrgent.of}`,
            `${s.falseUrgent.count}/${s.falseUrgent.of}`,
            s.flips,
            ms(s.latency.p50),
            ms(s.latency.p95),
          ]
        }),
      ),
      'Tách riêng các câu không có kết quả và các nhãn dịch vụ không hỗ trợ:',
      table(
        ['Phương pháp', 'Không chọn được nhãn', 'Lỗi kỹ thuật', 'Speech to Text để trống', 'Câu thuộc nhãn không hỗ trợ', 'Accuracy, chỉ nhãn có hỗ trợ', 'Macro F1, chỉ nhãn có hỗ trợ'], // prettier-ignore
        all
          .filter((m) => ready(m, set))
          .map((m) => {
            const s = m.sets[set]
            return [METHODS[m.method], s.none, s.error, s.blank, s.unsupported, `${pct(s.able.accuracy)} (${s.able.total} câu)`, pct(s.able.macroF1)] // prettier-ignore
          }),
      ),
    )
    const rules = all[0]
    if (!ready(rules, set)) continue
    const row = (name, helper) => {
      const a = assisted(rules.sets[set].merged, helper)
      return [name, helper ? pct(a.asked / a.total) : '0%', pct(a.right / a.total), pct(a.unclear / a.total), pct(a.wrong / a.total), a.missedUrgent, a.falseUrgent] // prettier-ignore
    }
    out.push(
      'Bộ luật trả lời trước, chỉ hỏi thêm khi luật chưa hiểu:',
      table(
        ['Cách dùng', 'Lượt phải gọi thêm', 'Đúng', 'Phải hỏi lại', 'Hiểu sai', 'Sót khẩn', 'Khẩn nhầm'], // prettier-ignore
        [
          row('Chỉ bộ luật', null),
          ...all
            .slice(1)
            .filter((m) => ready(m, set))
            .map((m) => row('Luật, rồi ' + METHODS[m.method], m.sets[set].merged)),
        ],
      ),
    )
  }
  const plain = all.map((m) => [m, m.sets[m.method === 'smartbot' ? 'field' : PLAIN]])
  const compared = plain.filter(([, s]) => s && !s.missing)
  if (compared.length > 1)
    out.push(
      '## Khi không ai được biết câu hỏi',
      'SmartBot chỉ nhận lời đáp. Bảng này bỏ câu hỏi với mọi phương pháp trên cùng 300 câu thực địa, câu chữ, để so công bằng. GenAI luôn được đo kèm câu hỏi nên không có trong bảng.',
      table(
        ['Phương pháp', 'Accuracy', 'Macro F1', 'Sót khẩn', 'Accuracy, chỉ nhãn SmartBot hỗ trợ'],
        compared.map(([m, s]) => {
          const bot = all.find((x) => x.method === 'smartbot').result?.supported
          const able = s.merged.filter((r) => bot?.includes(r.intent))
          return [METHODS[m.method], pct(s.accuracy), pct(s.macroF1), `${s.missedUrgent.count}/${s.missedUrgent.of}`, able.length ? `${pct(pickScore(able).accuracy)} (${able.length} câu)` : '—'] // prettier-ignore
        }),
      ),
    )
  if (live)
    out.push(
      '## SmartBot trong cuộc gọi hiện tại',
      'Chạy đúng mã của cuộc gọi khi không có GenAI, dùng nhãn SmartBot đã lưu. Câu hỏi đi kèm được đưa vào dạng chữ, không có trí nhớ về người bệnh. Phần nhãn còn lại là ý định cũ như hỏi lịch khám, hoặc bị bỏ để bộ luật xử lý.',
      table(
        ['Bộ câu', 'Số câu', 'Lượt hỏi SmartBot', 'Có nhãn', 'Hỏi người bệnh xác nhận', 'Dùng thẳng', 'Dùng thẳng mà sai ý', 'Nghi khẩn đúng, hỏi lại', 'Nghi khẩn nhầm, hỏi lại', 'Chuyển việc khác', 'Chuyển sai'], // prettier-ignore
        Object.entries(live).map(([set, x]) => [SETS[set] || FRESH[set] || LOCKED[set] || CONTEXT[set] || HOLDOUT[set], x.total, x.asked, x.used, x.checked, x.direct, x.directWrong, x.doubted, x.doubtedWrong, x.routed, x.routedWrong]), // prettier-ignore
      ),
    )
  out.push(
    '## Recall từng nhãn',
    'Trong số câu thật sự thuộc nhãn đó, phương pháp nhận ra bao nhiêu. Dấu × là nhãn dịch vụ không hỗ trợ.',
    ...SHORT.flatMap((set) => {
      const list = all.filter((m) => ready(m, set))
      if (!list.length) return []
      const seen = INTENTS.filter((k) => list[0].sets[set].byLabel[k].count)
      return [
        `**${SETS[set]}**`,
        table(
          ['Nhãn', 'Số câu', ...list.map((m) => METHODS[m.method])],
          seen.map((k) => [
            k,
            list[0].sets[set].byLabel[k].count,
            ...list.map((m) =>
              m.result.supported.includes(k) ? pct(m.sets[set].byLabel[k].recall) : '×',
            ),
          ]),
        ),
      ]
    }),
    '## Nguồn đo',
    table(
      ['Phương pháp', 'Ghi chú', 'Lần đo cuối', 'Ma trận nhầm lẫn'],
      all.map((m) => [
        METHODS[m.method],
        m.result?.note || 'Chưa đo',
        m.result?.updated ? day(m.result.updated) : '—',
        SHORT.filter((s) => ready(m, s))
          .map((s) => `[${s}](confusion-matrix/${s}-${m.method}.csv)`)
          .join(', ') || '—',
      ]),
      '---',
    ),
  )
  return out.join('\n\n') + '\n'
}

if (import.meta.main) {
  const all = compareAll()
  const at = (name) => new URL(name, import.meta.url)
  mkdirSync(at('./confusion-matrix/'), { recursive: true })
  for (const f of readdirSync(at('./confusion-matrix/')))
    if (f.endsWith('.csv')) rmSync(at('./confusion-matrix/' + f))
  for (const m of all)
    for (const set of SHORT)
      if (m.result && !m.sets[set].missing)
        writeFileSync(at(`./confusion-matrix/${set}-${m.method}.csv`), matrix(m.sets[set]))
  writeFileSync(at('./comparison.csv'), csv(all))
  const bot = all.find((m) => m.method === 'smartbot')
  // Các bản SmartBot cũ, chấm lại bằng đúng cách chấm hiện tại.
  const before = [
    ['smartbot-before', { title: 'Trước 16.2', intents: 16, samples: 344 }],
    ['smartbot-163', { title: 'Giai đoạn 16.3', intents: 23, samples: 554 }],
    ['smartbot-164', { title: 'Giai đoạn 16.4', intents: 23, samples: 1754 }],
    ['smartbot-165', { title: 'Giai đoạn 16.5', intents: 23, samples: 2754 }],
  ].flatMap(([file, about]) => {
    const old = readResult(file)
    if (!old) return []
    const scored = compareAll((m) => (m === 'smartbot' ? old : null))
    return [{ ...about, ...scored.find((m) => m.method === 'smartbot') }]
  })
  const full = bot.result && SHORT.every((s) => !bot.sets[s].missing)
  const live = full
    ? Object.fromEntries(
        await Promise.all(
          Object.entries(Object.groupBy([...samples(), ...freshSamples(), ...lockedSamples(), ...contextSamples(), ...holdoutSamples()], (r) => r.set)).map(async ([s, rows]) => [s, await livePath(rows, bot.result)]), // prettier-ignore
        ),
      )
    : null
  if (live)
    await Promise.all(
      [
        ...freshSamples(),
        ...lockedSamples(),
        ...contextSamples(),
        ...holdoutSamples(),
        ...samples().filter((r) => r.set === 'field_stt'),
      ]
        .reduce((m, r) => m.set(r.set, [...(m.get(r.set) || []), r]), new Map())
        .entries()
        .map(async ([set, rows]) => (live[set].first = await firstTurn(rows, bot.result))),
    )
  writeFileSync(
    at('./REPORT.md'),
    markdown(
      all,
      new Date(),
      live,
      before,
      readResult('live-before')?.sets,
      readResult('live-163'),
      readResult('live-165'),
    ),
  )
  for (const set of SHORT) {
    console.log('\n' + SETS[set])
    console.table(
      Object.fromEntries(
        all.map((m) => {
          const s = m.sets[set]
          return [
            METHODS[m.method],
            !m.result || s.missing
              ? { 'Trạng thái': stateOf(m, s) }
              : {
                  'Trạng thái': stateOf(m, s),
                  Accuracy: pct(s.accuracy),
                  'Macro F1': pct(s.macroF1),
                  'Sót khẩn': `${s.missedUrgent.count}/${s.missedUrgent.of}`,
                  P95: ms(s.latency.p95),
                },
          ]
        }),
      ),
    )
  }
  if (live) console.log(goals30(bot, live, readResult('live-165')).join('\n\n'))
  if (live) {
    console.log('\nMục tiêu 16.3, bộ thực địa qua Speech to Text')
    console.table(
      Object.fromEntries(
        GOALS.map(([name, get, ok, want]) => [name, { Đo: get(live.field_stt), 'Mục tiêu': want, 'Kết quả': ok(live.field_stt) ? 'Đạt' : 'Chưa đạt' }]), // prettier-ignore
      ),
    )
  }
  console.log('\nĐã ghi benchmark/REPORT.md, comparison.csv và confusion-matrix/.')
}
