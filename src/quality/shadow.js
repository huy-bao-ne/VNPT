// Shadow Mode: mỗi lời đáp của người bệnh được gửi thêm cho PhoBERT và XLM-R để so với bộ luật.
// Việc này chạy sau khi đã có câu trả lời, nên không thể làm chậm, đổi câu trả lời hay hạ cảnh báo khẩn.
import { randomUUID } from 'node:crypto'
import { screen } from '../dialogue.js'
import { percentiles } from '../observability/metrics.js'
import { redact } from '../safety.js'
import { sentences } from '../speech.js'
import { ruleIntent } from './rules.js'

export const LABELS =
  'confirm deny not_done better same worse unsure repeat pause urgent other'.split(' ')
export const MODELS = { phobert: 'PhoBERT', xlmr: 'XLM-R' }
// Ngưỡng nghi khẩn của từng mô hình, chọn trên tập dò. Xem ml/README.md.
export const WATCH = { phobert: 0.5, xlmr: 0.2 }
// Mục tiêu P95 cho thời gian suy luận trên CPU, mili giây.
export const TARGET = 200
const HOUR = 3600000
const MAX_OPEN = 4
const fault = (status, message) => Object.assign(Error(message), { status })

// Câu lưu để đối chiếu phải che kỹ hơn câu gửi VNPT, vì được giữ lại và bác sĩ khác có thể đọc.
export function hide(text, person) {
  return redact(text, person)
    .replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, '[EMAIL]')
    .replace(/(?<!\d)(?:19|20)\d{2}(?!\d)/g, '[NAM]')
    .replace(/\d(?:[ .-]?\d){5,}/g, '[SO]')
    .replace(/(?<!\p{L})(tên(?: là)?) (?!gì|thuốc)\p{L}+(?: \p{Lu}\p{L}*)*/giu, '$1 [TEN]')
}
// Mô hình học với một câu hỏi ngắn nên chỉ gửi câu hỏi cuối, bỏ lời dẫn.
export const lastQuestion = (text) =>
  sentences(text)
    .filter((s) => s.endsWith('?'))
    .at(-1) || ''

function readConfig(env) {
  if (env.AI_INFERENCE_ENABLED !== 'true') return { on: false, why: 'off' }
  // Bản này chỉ cho chạy đối chiếu. Tắt Shadow Mode là tắt mô hình, không phải cho mô hình quyết định.
  if (env.AI_SHADOW_MODE !== 'true') return { on: false, why: 'shadow_off' }
  const timeout = Number(env.AI_TIMEOUT_MS || 500)
  let url
  try {
    url = new URL(env.AI_SERVICE_URL || 'http://127.0.0.1:8001')
  } catch {}
  if (!/^https?:$/.test(url?.protocol || '') || !(timeout >= 50 && timeout <= 5000))
    return { on: false, why: 'config' }
  return { on: true, url: url.href.replace(/\/$/, ''), timeout }
}
const share = (x) => typeof x === 'number' && x >= 0 && x <= 1
function readModels(body) {
  const out = {}
  for (const key of Object.keys(MODELS)) {
    const m = body?.models?.[key]
    if (!m) continue
    if (
      !LABELS.includes(m.intent) ||
      !share(m.confidence) ||
      !share(m.urgent) ||
      !(m.ms >= 0 && m.ms < 60000) ||
      !/^[\w.-]{1,80}$/.test(m.version)
    )
      throw Error('bad')
    const { intent, confidence, urgent, ms, version } = m
    out[key] = { intent, confidence, urgent, ms, version }
  }
  if (!Object.keys(out).length) throw Error('bad')
  return out
}

// agree: cả ba giống nhau. review: có lệch. urgent: có bên nghi khẩn mà không phải cả ba. partial: thiếu mô hình.
export function verdict({ rule, models }) {
  const all = [rule.intent, ...Object.values(models).map((m) => m.intent)]
  const same = new Set(all).size === 1
  const worried =
    rule.risk !== 'none' ||
    all.includes('urgent') ||
    Object.entries(models).some(([k, m]) => m.urgent >= WATCH[k])
  if (worried && !(same && all[0] === 'urgent')) return 'urgent'
  if (Object.keys(models).length < 2) return 'partial'
  return same ? 'agree' : 'review'
}

const rate = (list, good) => {
  const count = list.filter(good).length
  return { count, of: list.length, rate: list.length ? count / list.length : null }
}
const timing = (list) => {
  const { count, p50, p95 } = percentiles(list)
  return { count, p50, p95, ok: count ? p95 <= TARGET : null }
}
export function summarizeChecks(rows) {
  const full = rows.filter((r) => Object.keys(r.models).length === 2)
  const judged = rows.filter((r) => r.label)
  const same = (a, b) => (r) => a(r) === b(r)
  const rule = (r) => r.rule.intent
  const pho = (r) => r.models.phobert?.intent
  const xlm = (r) => r.models.xlmr?.intent
  const seen = [...new Set(full.map(rule))]
  return {
    count: rows.length,
    partial: rows.length - full.length,
    agree: rate(full, (r) => rule(r) === pho(r) && rule(r) === xlm(r)),
    pairs: {
      rule_phobert: rate(full, same(rule, pho)),
      rule_xlmr: rate(full, same(rule, xlm)),
      phobert_xlmr: rate(full, same(pho, xlm)),
    },
    // Tỷ lệ lệch tính theo nhãn mà bộ luật đang dùng trong cuộc gọi.
    labels: seen
      .map((label) => ({
        label,
        ...rate(
          full.filter((r) => rule(r) === label),
          (r) => pho(r) !== label || xlm(r) !== label,
        ),
      }))
      .sort((a, b) => b.of - a.of),
    urgent: rows.filter((r) => verdict(r) === 'urgent').length,
    urgentOpen: rows.filter((r) => !r.label && verdict(r) === 'urgent').length,
    // Mô hình không thấy khẩn trong khi bộ luật báo khẩn. Cuộc gọi vẫn theo bộ luật.
    missed: Object.fromEntries(
      Object.keys(MODELS).map((k) => [
        k,
        rows.filter((r) => rule(r) === 'urgent' && r.models[k] && r.models[k].intent !== 'urgent')
          .length,
      ]),
    ),
    judged: judged.length,
    right: {
      rule: rate(judged, (r) => rule(r) === r.label),
      ...Object.fromEntries(
        Object.keys(MODELS).map((k) => [
          k,
          rate(
            judged.filter((r) => r.models[k]),
            (r) => r.models[k].intent === r.label,
          ),
        ]),
      ),
    },
    models: Object.fromEntries(
      Object.keys(MODELS).map((k) => {
        const got = rows.map((r) => r.models[k]).filter(Boolean)
        return [
          k,
          {
            confidence: got.length ? got.reduce((s, m) => s + m.confidence, 0) / got.length : null,
            versions: [...new Set(got.map((m) => m.version))].slice(0, 3),
            ...timing(got.slice(0, 1000).map((m) => m.ms)),
          },
        ]
      }),
    ),
    // Cả lượt gọi sang AI Service, gồm đường truyền và hai mô hình chạy lần lượt.
    total: timing(rows.slice(0, 1000).map((r) => r.totalMs)),
  }
}

export function createShadow({ env, read, write, request = fetch }) {
  const config = readConfig(env)
  const stats = { sent: 0, saved: 0, timeout: 0, offline: 0, bad: 0, busy: 0 }
  let open = 0

  async function check({ question, answer, alarm }) {
    const rule = ruleIntent({ question, answer })
    const from = performance.now()
    stats.sent++
    const response = await request(config.url + '/compare', {
      method: 'POST',
      redirect: 'error',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question, answer }),
      signal: AbortSignal.timeout(config.timeout),
    })
    if (!response.ok) throw Error(response.status === 503 ? 'offline' : 'bad')
    const models = readModels(await response.json())
    // Không lưu mã cuộc gọi, và chỉ lưu giờ, để không lần ngược ra người bệnh.
    const totalMs = Math.round((performance.now() - from) * 10) / 10
    const at = Math.floor(Date.now() / HOUR) * HOUR
    await write('saveModelCheck', [
      { id: randomUUID(), at, question, answer, rule, alarm, models, totalMs },
    ])
    stats.saved++
    return { rule, models }
  }
  const nameOf = (e) =>
    e.name === 'TimeoutError' ? 'timeout' : ['bad', 'offline'].includes(e.message) ? e.message : e instanceof SyntaxError ? 'bad' : 'offline' // prettier-ignore

  return {
    // Không bao giờ ném lỗi và nơi gọi không cần chờ. Trả về kết quả nếu đối chiếu được.
    async observe({ asked, text, person, alarm }) {
      if (!config.on) return
      // Dịch vụ đang chậm thì bỏ bớt lượt đối chiếu thay vì dồn hàng.
      if (open >= MAX_OPEN) return void stats.busy++
      open++
      try {
        const verify = /năm sinh/.test(asked)
        // Lúc xác minh, người bệnh đọc năm sinh. Chỉ đối chiếu nếu họ kêu cứu.
        if (verify && screen(text) !== 'urgent') return
        const known = typeof person === 'function' ? await person() : person
        if (!known) return
        return await check({
          question: verify ? '' : hide(lastQuestion(asked), known).slice(0, 500),
          answer: hide(text, known).slice(0, 500),
          alarm: Boolean(alarm),
        })
      } catch (e) {
        stats[nameOf(e)]++
      } finally {
        open--
      }
    },
    async service() {
      if (!config.on) return { state: config.why, models: [] }
      try {
        const signal = AbortSignal.timeout(Math.max(config.timeout, 1000))
        const r = await request(config.url + '/models', { redirect: 'error', signal })
        if (!r.ok) throw Error('bad')
        const { models } = await r.json()
        const list = Object.keys(MODELS).map((key) => {
          const m = models.find((x) => x.key === key)
          return { key, ready: m?.ready === true, version: m?.ready ? String(m.version) : null }
        })
        return { state: list.every((m) => m.ready) ? 'ok' : 'partial', models: list }
      } catch {
        return { state: 'offline', models: [] }
      }
    },
    // withRows: chỉ bác sĩ được xem câu nói.
    async page(withRows) {
      const [rows, service] = await Promise.all([read('modelChecks', []), this.service()])
      const marked = rows.map((r) => ({ ...r, status: verdict(r) }))
      const waiting = marked.filter((r) => r.status === 'urgent' && !r.label)
      return {
        service: { ...service, timeout: config.timeout ?? null },
        stats,
        target: TARGET,
        summary: summarizeChecks(rows),
        ...(withRows
          ? { rows: [...new Set([...waiting.slice(0, 200), ...marked.slice(0, 300)])] }
          : {}),
      }
    },
    async label(id, label, actor) {
      if (!LABELS.includes(label)) throw fault(400, 'Chọn một nhãn trong danh sách.')
      await write('labelModelCheck', [id, label, actor])
      return { id, label }
    },
    async remove(id, actor) {
      await write('removeModelCheck', [id, actor])
      return { removed: true }
    },
    // Cùng dạng với ml/corpus/intent-train.json để đưa thẳng vào lần huấn luyện sau.
    async export(actor) {
      const rows = await write('exportModelChecks', [actor])
      return {
        format: 'careloop-intent/1',
        rows: rows.map(({ id, question, answer, label }) => ({
          id,
          question,
          answer,
          intent: label,
          region: '',
          source: 'confirmed',
        })),
      }
    },
  }
}
