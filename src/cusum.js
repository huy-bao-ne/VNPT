// Ngưỡng huyết áp bác sĩ duyệt và CUSUM (k = 0.5, h = 10) với mốc riêng từ 21 lần đo đầu.
export const BASELINE_COUNT = 21
export const CUSUM_K = 0.5
export const CUSUM_H = 10
export const DEFAULT_LIMITS = {
  safeSys: [95, 155],
  safeDia: [55, 95],
  alertSys: [90, 160],
  alertDia: [55, 100],
  urgentSys: [80, 180],
  urgentDia: [50, 120],
}

// “Một trăm chín mươi lăm trên tám mươi” thành “195 trên 80”. Chỉ đổi số từ một trăm và số sau “trên”.
const UNIT = { một: 1, mốt: 1, hai: 2, ba: 3, bốn: 4, tư: 4, năm: 5, lăm: 5, nhăm: 5, sáu: 6, bảy: 7, bẩy: 7, tám: 8, chín: 9 } // prettier-ignore
const U = Object.keys(UNIT).join('|')
const TENS = `(?:mười(?: (?:${U}))?|(?:${U})(?: mươi)?(?: (?:${U}))?)`
const HUNDRED = new RegExp(
  `(?<!\\p{L})(một|hai|1|2) trăm(?: (?:(?:linh|lẻ) (${U}|mấy)|(${TENS})))?(?!\\p{L})`,
  'gu',
)
const LOWER = new RegExp(`(?<=\\d (?:trên|phần) )(${TENS})(?!\\p{L})`, 'gu')
function tens(words) {
  const list = words.split(' ')
  if (list[0] === 'mười') return 10 + (UNIT[list[1]] || 0)
  return UNIT[list[0]] * 10 + (UNIT[list.at(-1)] && list.length > 1 ? UNIT[list.at(-1)] : 0)
}
function spokenDigits(text) {
  return text
    .replace(
      HUNDRED,
      (_, h, odd, rest) =>
        (UNIT[h] || Number(h)) * 100 + (odd ? UNIT[odd] || 0 : rest ? tens(rest) : 0),
    ) // prettier-ignore
    .replace(LOWER, (words) => tens(words))
}

export function parseBloodPressure(text) {
  if (typeof text !== 'string') return null
  const lower = spokenDigits(text.normalize('NFC').toLowerCase())
  const contextual = /(?:huyết áp|huyet ap|mmhg|tâm thu|tam thu|đo được|do duoc)/i.test(lower)
  const pattern = /\b(\d{2,3})\s*(?:\/|trên|tren)\s*(\d{2,3})\b/gi
  for (const m of lower.matchAll(pattern)) {
    const sys = Number(m[1]),
      dia = Number(m[2])
    if (sys >= 70 && sys <= 260 && dia >= 35 && dia <= 170 && sys > dia + 10) {
      if (contextual || m[0].includes('trên') || m[0].includes('tren') || sys >= 95) {
        return { sys, dia }
      }
    }
  }
  const single = lower.match(/(?:huyết áp|huyet ap)[^0-9]{0,20}\b(1[6-9]\d|2[0-5]\d|[6-8]\d)\b/)
  if (single) {
    const sys = Number(single[1])
    return { sys, dia: null }
  }
  return null
}

export function analyzeReadings(readings, custom = {}) {
  const lim = { ...DEFAULT_LIMITS, ...custom }
  const threshold = Number.isFinite(custom.cusumH) && custom.cusumH > 0 ? custom.cusumH : CUSUM_H
  if (!Array.isArray(readings) || !readings.length) {
    return {
      count: 0,
      baselineLocked: false,
      baseline: null,
      latest: null,
      cusum: 0,
      threshold,
      direction: 'none',
      status: 'normal',
      alertIndex: -1,
    }
  }
  const latest = readings.at(-1)
  let status = 'normal'
  if (
    latest.sys >= lim.urgentSys[1] ||
    latest.sys <= lim.urgentSys[0] ||
    latest.dia >= lim.urgentDia[1] ||
    latest.dia <= lim.urgentDia[0]
  ) {
    status = 'urgent'
  } else if (
    latest.sys >= lim.alertSys[1] ||
    latest.sys <= lim.alertSys[0] ||
    latest.dia >= lim.alertDia[1] ||
    latest.dia <= lim.alertDia[0]
  ) {
    status = 'threshold'
  }

  const head = readings.slice(0, BASELINE_COUNT)
  const baselineLocked =
    head.length === BASELINE_COUNT &&
    head.every(
      (r) =>
        r.sys >= lim.safeSys[0] &&
        r.sys <= lim.safeSys[1] &&
        r.dia >= lim.safeDia[0] &&
        r.dia <= lim.safeDia[1],
    )

  if (!baselineLocked) {
    if (status === 'normal' && readings.length >= 3) {
      const recent = readings.slice(-5)
      const avgSys = recent.reduce((s, r) => s + r.sys, 0) / recent.length
      if (avgSys >= lim.alertSys[1] || avgSys <= lim.alertSys[0]) status = 'threshold'
    }
    return {
      count: readings.length,
      baselineLocked: false,
      baseline: null,
      latest,
      cusum: 0,
      threshold,
      direction: 'none',
      status,
      alertIndex: status !== 'normal' ? readings.length - 1 : -1,
    }
  }

  const meanSys = head.reduce((s, r) => s + r.sys, 0) / BASELINE_COUNT
  const meanDia = head.reduce((s, r) => s + r.dia, 0) / BASELINE_COUNT
  const variance =
    head.reduce((s, r) => s + (r.sys - meanSys) ** 2, 0) / Math.max(1, BASELINE_COUNT - 1)
  const sdSys = Math.max(3.5, Math.sqrt(variance))

  let sPlus = 0,
    sMinus = 0,
    alertIndex = -1
  for (let i = BASELINE_COUNT; i < readings.length; i++) {
    const z = (readings[i].sys - meanSys) / sdSys
    sPlus = Math.max(0, sPlus + z - CUSUM_K)
    sMinus = Math.max(0, sMinus - z - CUSUM_K)
    if (alertIndex === -1 && Math.max(sPlus, sMinus) >= threshold) alertIndex = i
  }
  const cusum = Math.round(Math.max(sPlus, sMinus) * 10) / 10
  const direction = sPlus >= sMinus ? (cusum > 0 ? 'up' : 'none') : 'down'
  if (status === 'normal' && cusum >= threshold) status = 'drift'

  return {
    count: readings.length,
    baselineLocked: true,
    baseline: {
      sys: Math.round(meanSys),
      dia: Math.round(meanDia),
      sd: Math.round(sdSys * 10) / 10,
    },
    latest,
    cusum,
    threshold,
    direction,
    status,
    alertIndex,
  }
}

// Ước tính số viên còn lại từ lần cấp gần nhất để nhắc đếm thuốc trước cuộc gọi.
export function estimateMedication(person) {
  const dispensed = Number(person?.dispensed) || 0
  const elapsed = Number(person?.elapsedDays) || 0
  const daily = Number(person?.daily) || 1
  const daysToVisit = Number(person?.days) || 7
  if (!dispensed) return null
  const estimatedLeft = Math.max(0, dispensed - elapsed * daily)
  const estimatedDays = Math.floor(estimatedLeft / daily)
  const lowBeforeVisit = estimatedDays < daysToVisit
  return {
    dispensed,
    elapsed,
    daily,
    estimatedLeft,
    estimatedDays,
    daysToVisit,
    lowBeforeVisit,
  }
}
