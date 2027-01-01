// So sánh bộ luật, mô hình cơ sở và các mô hình huấn luyện trên Kaggle:
//   node ml/evaluate.js                         bộ luật và TF-IDF
//   node ml/evaluate.js ml/predictions/*.json   thêm dự đoán tải về từ Kaggle
// Tham số chỉ được chọn trên tập dò. Ba bộ kiểm tra chỉ in điểm tổng, không in câu sai.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { predict, train } from './baseline.js'
import { INTENTS } from './build-dataset.js'
import { decide } from './decide.js'
import { SETS, evalSets } from './eval-sets.js'
import { measure } from './metrics.js'
import { markdown } from './report.js'
import { ruleIntent } from '../src/quality/rules.js'

const here = (name) => new URL(name, import.meta.url)
const keyOf = (r) => r.set + '/' + r.id
const quantile = (list, q) => list.toSorted((a, b) => a - b)[Math.floor((list.length - 1) * q)]
const best = (p) => INTENTS.reduce((a, _, i) => (p[i] > p[a] ? i : a), 0)
const URGENT = INTENTS.indexOf('urgent')

// Dự đoán của một mô hình: Map từ câu sang dãy xác suất theo thứ tự INTENTS.
export function readPredictions(file) {
  const { model, labels, latency, rows, note } = JSON.parse(readFileSync(file, 'utf8'))
  const order = INTENTS.map((k) => labels.indexOf(k))
  if (order.includes(-1) || labels.length !== INTENTS.length)
    throw Error(`${model}: bộ nhãn không khớp.`)
  const probs = new Map()
  for (const r of rows) {
    if (r.p.length !== labels.length || Math.abs(r.p.reduce((a, b) => a + b, 0) - 1) > 0.01)
      throw Error(`${model}: xác suất của ${r.set}/${r.id} không hợp lệ.`)
    probs.set(
      keyOf(r),
      order.map((i) => r.p[i]),
    )
  }
  return { name: model, latency, note, probs }
}
function baseline(rows) {
  const data = JSON.parse(readFileSync(here('./corpus/intent-train.json'), 'utf8'))
  const learn = data.filter((r) => r.split === 'train')
  const dev = data.filter((r) => r.split === 'dev')
  let chosen = null
  for (const decay of [0, 1e-5, 1e-4])
    for (const epochs of [8, 20]) {
      const model = train(learn, INTENTS, { epochs, decay })
      const got = dev.map((r) => ({ ...r, got: INTENTS[best(predict(r, model))] }))
      const { macroF1 } = measure(got, INTENTS)
      if (!chosen || macroF1 > chosen.macroF1) chosen = { macroF1, model, decay, epochs }
    }
  const times = []
  const probs = new Map()
  for (const r of rows) {
    const from = performance.now()
    const p = predict(r, chosen.model)
    times.push(performance.now() - from)
    probs.set(keyOf(r), p)
  }
  return {
    name: 'TF-IDF + Logistic Regression',
    latency: { p50: quantile(times, 0.5), p95: quantile(times, 0.95) },
    note: `epochs ${chosen.epochs}, decay ${chosen.decay}, ${chosen.model.index.size} đặc trưng`,
    probs,
  }
}
// Hai ngưỡng của bộ quyết định, chọn trên tập dò: ít trả lời sai trước, rồi mới tới ít hỏi lại.
function thresholds(dev, probs, rules) {
  let chosen = null
  for (const sure of [0.5, 0.6, 0.7, 0.8, 0.9])
    for (const urgent of [0.2, 0.3, 0.5]) {
      const r = combined(dev, probs, rules, { sure, urgent })
      const cost = r.wrong + 0.3 * r.asked
      if (!chosen || cost < chosen.cost) chosen = { cost, sure, urgent }
    }
  return { sure: chosen.sure, urgent: chosen.urgent }
}
function combined(rows, probs, rules, limits) {
  const count = { right: 0, asked: 0, wrong: 0, missedUrgent: 0, falseAlert: 0, flips: 0 }
  const SIDE = { confirm: 1, not_done: -1, deny: -1 }
  for (const r of rows) {
    const rule = rules.get(keyOf(r))
    const p = probs?.get(keyOf(r))
    const at = p && best(p)
    // Không có mô hình thì coi như mô hình luôn đồng ý với bộ luật.
    const said = p
      ? { intent: INTENTS[at], p: p[at], urgent: p[URGENT] }
      : { intent: rule.intent, p: 1, urgent: 0 }
    const out = decide(rule, said, limits)
    // “other” cho một lời đáp có nghĩa tức là trợ lý chưa hiểu và sẽ hỏi lại, không phải hiểu sai.
    const lost = out.intent === 'other' && r.intent !== 'other'
    if (out.action === 'ask' || lost) count.asked++
    else if (out.intent === r.intent) count.right++
    else count.wrong++
    if (r.intent === 'urgent' && out.action === 'answer') count.missedUrgent++
    if (r.intent !== 'urgent' && out.action === 'alert') count.falseAlert++
    if (out.action === 'answer' && SIDE[out.intent] * SIDE[r.intent] === -1) count.flips++
  }
  return { ...count, total: rows.length }
}

export function compareAll(files = []) {
  const rows = evalSets()
  const rules = new Map()
  const times = []
  for (const r of rows) {
    const from = performance.now()
    rules.set(keyOf(r), r.answer ? ruleIntent(r) : { intent: 'unclear', risk: 'none' })
    times.push(performance.now() - from)
  }
  const models = [baseline(rows), ...files.map(readPredictions)]
  for (const m of models) {
    const missing = rows.filter((r) => !m.probs.has(keyOf(r))).length
    if (missing)
      throw Error(
        `${m.name}: thiếu dự đoán cho ${missing} câu. Tạo lại eval-sets.json rồi chạy lại.`,
      )
  }
  const sets = Object.groupBy(rows, (r) => r.set)
  const score = (pick) =>
    Object.fromEntries(
      Object.entries(sets).map(([set, list]) => [
        set,
        measure(
          list.map((r) => ({ ...r, got: pick(r) })),
          INTENTS,
        ),
      ]),
    )
  return {
    at: new Date().toISOString(),
    labels: INTENTS,
    sets: SETS,
    results: [
      {
        name: 'Bộ luật hiện tại',
        latency: { p50: quantile(times, 0.5), p95: quantile(times, 0.95) },
        sets: score((r) => rules.get(keyOf(r)).intent),
        together: Object.fromEntries(
          Object.entries(sets).map(([set, list]) => [set, combined(list, null, rules)]),
        ),
      },
      ...models.map((m) => {
        const limits = thresholds(sets.dev, m.probs, rules)
        return {
          name: m.name,
          latency: m.latency,
          note: m.note,
          // Câu VNPT không nghe ra chữ nào thì không mô hình nào được đoán.
          sets: score((r) => (r.answer ? INTENTS[best(m.probs.get(keyOf(r)))] : 'unclear')),
          limits,
          together: Object.fromEntries(
            Object.entries(sets).map(([set, list]) => [
              set,
              combined(list, m.probs, rules, limits),
            ]),
          ),
        }
      }),
    ],
  }
}

const pct = (x) => (x === null || x === undefined ? '—' : (x * 100).toFixed(1))
function print(report) {
  for (const [set, name] of Object.entries(report.sets)) {
    console.log(`\n${name} (${report.results[0].sets[set].total} câu)`)
    console.table(
      Object.fromEntries(
        report.results.map((m) => {
          const s = m.sets[set]
          return [
            m.name,
            {
              Accuracy: pct(s.accuracy),
              'Macro F1': pct(s.macroF1),
              'Sót khẩn': `${s.missedUrgent.count}/${s.missedUrgent.of}`,
              'Khẩn nhầm': `${s.falseUrgent.count}/${s.falseUrgent.of}`,
              'Nhầm có/không': s.flips,
              'Bắc/Trung/Nam': ['north', 'central', 'south']
                .map((r) => pct(s.region[r]))
                .join(' / '),
            },
          ]
        }),
      ),
    )
    console.table(
      Object.fromEntries(
        report.results.map((m) => {
          const t = m.together[set]
          return [
            m.limits ? 'Luật + ' + m.name : m.name,
            {
              'Đúng %': pct(t.right / t.total),
              'Hỏi lại %': pct(t.asked / t.total),
              'Sai %': pct(t.wrong / t.total),
              'Sót khẩn': t.missedUrgent,
              'Khẩn nhầm': t.falseAlert,
              'Nhầm có/không': t.flips,
            },
          ]
        }),
      ),
    )
  }
  for (const m of report.results)
    console.log(m.name, '| CPU ms, trung vị', m.latency?.p50?.toFixed(2), 'P95', m.latency?.p95?.toFixed(2), m.note || '', m.limits || '') // prettier-ignore
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const given = process.argv.slice(2)
  const folder = here('./predictions/')
  const files = given.length
    ? given.map((f) => pathToFileURL(f))
    : existsSync(folder)
      ? readdirSync(folder)
          .filter((f) => f.endsWith('.json'))
          .map((f) => new URL(f, folder))
      : []
  const report = compareAll(files)
  print(report)
  mkdirSync(here('./results/'), { recursive: true })
  writeFileSync(here('./results/REPORT.md'), markdown(report))
  writeFileSync(here('./results/comparison.json'), JSON.stringify(report, null, 1) + '\n')
}
