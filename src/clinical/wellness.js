import { VITALS_60DAYS } from '../../datasets/index.js'
import { fault } from '../voice.js'
const dayMs = 86400000
const toDay = (ms) => Math.floor((ms + 7 * 3600000) / dayMs)
const date = (day) => new Date(day * dayMs).toISOString().slice(0, 10)
const mean = (values) => values.reduce((sum, x) => sum + x, 0) / values.length
const rounded = (x) => Math.round(x * 100) / 100
export const measures = {
  weightKg: { label: 'Cân nặng', unit: 'kg', resolution: 0.1 },
  sleepHours: { label: 'Giấc ngủ', unit: 'giờ', resolution: 0.1 },
}
export function parseDay(raw, now) {
  const today = toDay(now)
  if (raw === undefined) return today
  if (typeof raw !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(raw))
    throw fault(422, 'Cần ngày theo định dạng năm-tháng-ngày.')
  const day = Date.parse(raw + 'T00:00:00Z') / dayMs
  if (!Number.isInteger(day) || date(day) !== raw || day > today || day < today - 59)
    throw fault(422, 'Chỉ nhập ngày có thật trong 60 ngày gần nhất.')
  return day
}
export function valuesOf(data) {
  const result = {}
  const weight =
    data.weightKg !== undefined ? data.weightKg : data.weight === 0 ? undefined : data.weight
  if (weight !== undefined) {
    if (!Number.isFinite(weight) || weight <= 0 || weight > 500)
      throw fault(422, 'Cân nặng phải lớn hơn 0 và không quá 500 kg.')
    result.weightKg = weight
  }
  if (data.sleepHours !== undefined) {
    if (!Number.isFinite(data.sleepHours) || data.sleepHours < 0 || data.sleepHours > 24)
      throw fault(422, 'Số giờ ngủ cần nằm trong khoảng 0–24.')
    result.sleepHours = data.sleepHours
  }
  return result
}
// 21 recorded days, gaps left blank. A change in a series is not a clinical diagnosis.
function describe(rows, key, today, h) {
  const points = rows.filter((p) => p.metric === key)
  const window = points.filter((p) => p.day >= today - 59)
  const series = points.filter((p) => p.current)
  const latest = window.at(-1)
  const days = window.filter((p) => p.current)
  const recent = days.filter((p) => p.day > today - 7)
  const previous = days.filter((p) => p.day > today - 14 && p.day <= today - 7)
  const average = (group) => (group.length >= 4 ? rounded(mean(group.map((p) => p.amount))) : null)
  const nowAvg = average(recent),
    prevAvg = average(previous)
  let baseline = null,
    shift = null
  if (series.length >= 21) {
    const first = series.slice(0, 21).map((p) => p.amount)
    const center = mean(first)
    const spread = Math.max(
      measures[key].resolution,
      Math.sqrt(first.reduce((s, x) => s + (x - center) ** 2, 0) / 20),
    )
    baseline = rounded(center)
    let up = 0,
      down = 0
    for (const p of series.slice(21)) {
      const z = (p.amount - center) / spread
      up = Math.max(0, up + z - 0.5)
      down = Math.max(0, down - z - 0.5)
    }
    const score = Math.max(up, down)
    shift = {
      score: rounded(score),
      threshold: h,
      direction: score === 0 ? 'flat' : up >= down ? 'up' : 'down',
      flagged: score >= h && days.length > 0,
    }
  }
  return {
    key,
    ...measures[key],
    baseline,
    shift,
    baselineCount: Math.min(21, series.length),
    latest: latest?.amount ?? null,
    latestDay: latest ? date(latest.day) : null,
    nowAvg,
    prevAvg,
    change: nowAvg !== null && prevAvg !== null ? rounded(nowAvg - prevAvg) : null,
    recentCount: recent.length,
    previousCount: previous.length,
    missing: 60 - window.length,
    points: window.map((p) => ({
      day: date(p.day),
      index: p.day - today + 59,
      value: p.amount,
      source: p.origin,
      current: p.current,
    })),
  }
}
export function wellnessView(db, person, h = 10, now = Date.now()) {
  const today = toDay(now)
  const reset =
    db.prepare('SELECT changed FROM wellness_reset WHERE person=?').get(person)?.changed || 0
  const rows = db
    .prepare(
      'SELECT metric,day,amount,origin,entered FROM wellness WHERE person=? AND day>=? AND day<=? ORDER BY day',
    )
    .all(person, today - 59, today)
  const data = rows.map((r) => ({ ...r, current: r.entered >= reset && r.day >= toDay(reset) }))
  // Keep the original 21-day reference even once those points are off the chart.
  for (const key of Object.keys(measures)) {
    const first = db
      .prepare(
        'SELECT metric,day,amount,origin FROM wellness WHERE person=? AND metric=? AND day>=? AND day<? AND entered>=? ORDER BY day LIMIT 21',
      )
      .all(person, key, toDay(reset), today - 59, reset)
    for (const p of first) data.push({ ...p, current: true })
  }
  data.sort((a, b) => a.day - b.day)
  const summarize = (all) => Object.keys(measures).map((key) => describe(all, key, today, h))
  const example =
    person % 2 === 0
      ? VITALS_60DAYS.shifted2Sigma[(person - 1) % 60]
      : VITALS_60DAYS.stable[(person - 1) % 60]
  const exampleRows = example.readings.flatMap((p) =>
    Object.keys(measures).map((metric) => ({
      metric,
      day: today - 59 + p.at,
      amount: p[metric],
      origin: 'demo',
      current: true,
    })),
  )
  return {
    today: date(today),
    minimum: date(today - 59),
    metrics: summarize(data),
    demo: summarize(exampleRows),
    exampleId: example.id,
    resetAt: reset || null,
  }
}
