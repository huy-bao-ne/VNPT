import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { understand } from '../src/quality/grade.js'
import { grade } from './context.js'
import heard from '../datasets/context-120-heard.json' with { type: 'json' }
import { holdoutSamples, readResult, samples } from './lib.js'
import { firstTurn } from './compare.js'
const path = process.argv[2] || 'datasets/g30/'
const raw = readFileSync(path + 'holdout.jsonl')
if (
  createHash('sha256').update(raw).digest('hex') !==
  readFileSync(path + 'holdout.sha256', 'utf8').trim()
)
  throw Error('Holdout changed')
const data = raw
  .toString()
  .trim()
  .split('\n')
  .map((s) => JSON.parse(s))
const times = []
function classify(row) {
  const t = performance.now()
  const got = understand(row.text)
  times.push(performance.now() - t)
  return { ...row, got }
}
function metrics(rows) {
  const count = (fn) => rows.filter(fn).length
  const labels = [...new Set(rows.map((r) => r.expect))]
  const byIntent = {},
    matrix = {}
  for (const label of labels) {
    const tp = count((r) => r.expect === label && r.got === label),
      positive = count((r) => r.got === label),
      actual = count((r) => r.expect === label)
    byIntent[label] = {
      precision: positive ? tp / positive : 0,
      recall: tp / actual,
      f1: (2 * tp) / (positive + actual),
    }
    matrix[label] = Object.fromEntries(
      Object.entries(
        Object.groupBy(
          rows.filter((r) => r.expect === label),
          (r) => r.got,
        ),
      ).map(([k, v]) => [k, v.length]),
    )
  }
  return {
    n: rows.length,
    accuracy: count((r) => r.expect === r.got) / rows.length,
    macroF1: Object.values(byIntent).reduce((s, r) => s + r.f1, 0) / labels.length,
    byIntent,
    matrix,
  }
}
const group = (rows) =>
  Object.fromEntries(
    Object.entries(Object.groupBy(rows, (r) => r.region)).map(([k, v]) => [k, metrics(v).accuracy]),
  )
const rows = data.map(classify)
times.sort((a, b) => a - b)
const context = { text: grade((r) => r.text), stt: grade((r) => heard.heard[r.id]) }
const replay = readResult('smartbot')
const stt = holdoutSamples().filter((r) => r.set === 'holdout_stt')
const missed = []
for (const r of stt.filter((r) => r.intent === 'urgent')) {
  const result = await firstTurn([r], replay)
  if (!result.urgent.now)
    missed.push({ id: r.id, action: Object.keys(result.urgent).find((k) => result.urgent[k]) })
}
const regression = {}
const negatives = await firstTurn(
  stt.filter((r) => r.intent !== 'urgent'),
  replay,
)
const actual = stt.filter((r) => r.intent === 'urgent').length
const combined = {
  n: stt.length,
  urgent: actual,
  immediate: actual - missed.length,
  falseImmediate: negatives.other.now,
}

for (const set of ['field_stt', 'holdout_stt']) {
  const saved = new Map(replay.rows.filter((r) => r.set === set).map((r) => [r.id, r]))
  const source = [...samples(), ...holdoutSamples()]
  const cases = source
    .filter((r) => r.set === set)
    .map((r) => ({
      id: r.id,
      expect: r.intent,
      region: r.region,
      got: saved.get(r.id)?.got || 'none',
    }))
  const errors = cases
    .filter((r) => r.expect !== r.got)
    .map((r) => {
      const original =
        source.find((x) => x.id === r.id && x.set === set.replace('_stt', ''))?.answer || ''
      const heard = source.find((x) => x.id === r.id && x.set === set)?.answer || ''
      const signals = []
      const gold = (s) =>
        s
          .toLowerCase()
          .normalize('NFC')
          .replace(/[^\p{L}0-9 ]/gu, '')
          .trim()
      if (gold(original) !== gold(heard)) signals.push('stt_difference')
      if (!saved.get(r.id)?.raw) signals.push('no_label')
      else signals.push('intent')
      for (const [key, re] of Object.entries({
        negation: /không|chẳng|chưa|nỏ|hổng/,
        subject: /chồng|vợ|bố|mẹ|ông nhà/,
        context: /nếu|giả sử|làm sao/,
        time: /hôm qua|tuần trước|ngày xưa/,
        severity: /dữ|lắm|nặng|cấp/,
        dialect: /rứa|tui|chừ|hổng|mệ/,
        repair: /à không|nhầm|lộn/,
        multiple: /nhưng|vừa .*vừa| và /,
      }))
        if (re.test(gold(original))) signals.push(key)
      return { ...r, signals }
    })
  regression[set] = {
    ...metrics(cases),
    region: group(cases),
    misses: errors,
    signals: Object.fromEntries(
      [
        ...Map.groupBy(
          errors.flatMap((r) => r.signals),
          (s) => s,
        ),
      ].map(([k, v]) => [k, v.length]),
    ),
  }
}
console.log(
  JSON.stringify(
    {
      source: 'Offline rules + cached SmartBot and machine STT',
      context,
      combined,
      rules: metrics(rows),
      region: group(rows),
      latency: [0.5, 0.95, 0.99].map((q) => times[Math.ceil(times.length * q) - 1]),
      wrong: rows.filter((r) => r.got !== r.expect).map(({ id, expect, got }) => [id, expect, got]),
      missed,
      regression,
    },
    null,
    2,
  ),
)
