// Dữ liệu cho trang Đánh giá chất lượng AI: các lần chấm đã lưu, chấm lại bằng bộ luật đang chạy.
import { randomUUID } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { Worker } from 'node:worker_threads'
import { SETS, caseById } from '../../datasets/quality-sets.js'
import { AGES, DEVICES } from './field.js'
import { summarize } from './grade.js'

const fault = (status, message) => Object.assign(Error(message), { status })
const SAVED = new URL('../../datasets/quality-runs.json', import.meta.url)
const saved = existsSync(SAVED) ? JSON.parse(readFileSync(SAVED, 'utf8')) : { runs: [] }
export const SOURCES = {
  people: 'Giọng người thật',
  synthetic: 'Giọng máy VNPT, tiếng ồn giả lập',
  text: 'Chỉ câu chữ, không qua Speech to Text',
}
const NOISE = ['quiet', 'fan', 'tv', 'road', 'talker']
const DISTANCE = ['near', 'arm', 'far']
const MANNER = ['natural', 'fast', 'slow', 'pause', 'quiet']
const MAX_ROWS = 2000

// Chấm một lượt tốn vài giây nên chạy ở luồng riêng, không làm chậm cuộc gọi.
function gradeApart(rows) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./replay.js', import.meta.url), {
      workerData: { quality: true, rows },
    })
    worker.once('message', (out) => {
      resolve(out)
      worker.terminate()
    })
    worker.once('error', reject)
  })
}

// Chỉ nhận mã câu đã biết và chữ máy nghe được. Câu gốc, ý đúng và điểm đều do máy chủ tự điền.
export function readUpload(body) {
  if (body?.format !== 'careloop-quality/1' || !Array.isArray(body.rows))
    throw fault(400, 'Tệp này không phải kết quả từ lệnh voice:score.')
  if (!SETS[body.set]) throw fault(400, 'Không biết bộ câu trong tệp.')
  if (!['people', 'synthetic'].includes(body.source)) throw fault(400, 'Tệp thiếu nguồn giọng nói.')
  if (!body.rows.length || body.rows.length > MAX_ROWS)
    throw fault(400, `Tệp cần từ 1 đến ${MAX_ROWS} câu.`)
  const pick = (value, list) => (list.includes(value) ? { value } : null)
  const seen = new Set()
  return body.rows.map((r) => {
    const row = caseById(r?.id)
    if (!row || row.set !== body.set) throw fault(400, 'Tệp có mã câu không thuộc bộ này.')
    if (typeof r.heard !== 'string' || r.heard.length > 500)
      throw fault(400, 'Tệp có câu thiếu chữ máy nghe được.')
    const speakerId = String(r.speakerId || '')
    if (!/^[A-Za-z0-9_-]{1,24}$/.test(speakerId)) throw fault(400, 'Mã người đọc không hợp lệ.')
    const key = speakerId + '/' + r.id
    if (seen.has(key)) throw fault(400, 'Tệp có câu bị lặp.')
    seen.add(key)
    const out = { id: r.id, speakerId, heard: r.heard.trim() }
    for (const [name, list] of Object.entries({
      noise: NOISE,
      distance: DISTANCE,
      manner: MANNER,
      ageGroup: AGES,
      device: DEVICES,
    })) {
      const hit = pick(r[name] ?? row[name], list)
      if (hit) out[name] = hit.value
    }
    return out
  })
}

export function createQuality({ read, write }) {
  const graded = new Map()
  // Bộ luật không đổi khi máy chủ đang chạy, nên mỗi lần chấm chỉ cần chấm lại một lần.
  function gradeNow(run) {
    // Rút đồng ý làm một lần chấm ngắn đi, nên số câu cũng nằm trong khóa.
    const key = run.id + ':' + run.rows.length
    if (!graded.has(key)) {
      const job = gradeApart(
        run.rows.map((r) => ({
          row: caseById(r.id),
          ...(r.heard === undefined ? {} : { heard: r.heard }),
        })),
      )
      graded.set(key, job)
      job.catch(() => graded.delete(key))
    }
    return graded.get(key)
  }
  async function all() {
    const mine = (await read('qualityRuns', [])).map((r) => ({ ...r, mine: true }))
    // Câu đã bị rút khỏi bộ kiểm thử thì không chấm nữa.
    return [...mine, ...saved.runs].map((r) => ({
      ...r,
      rows: r.rows.filter((x) => caseById(x.id)),
    }))
  }
  const status = (was, now) =>
    was.right ? (now.right ? 'right' : 'broken') : now.right ? 'fixed' : 'wrong'

  return {
    // Mọi câu do người tham gia đọc trong một bộ. Tải lên nhiều lần thì lấy lần mới nhất của từng câu.
    async people(set) {
      const latest = new Map()
      for (const run of (await all()).sort((a, b) => b.at - a.at))
        if (run.set === set && run.source === 'people')
          for (const row of run.rows) {
            const key = row.speakerId + '/' + row.id
            const { expect, region } = caseById(row.id)
            if (!latest.has(key)) latest.set(key, { ...row, expect, region })
          }
      return [...latest.values()]
    },
    async page(wanted) {
      const runs = await all()
      const list = await Promise.all(
        runs.map(async (run) => {
          const now = await gradeNow(run)
          const cases = run.rows.map((was, i) => {
            const { text, expect, region } = caseById(was.id)
            return { ...was, text, expect, region, now: now[i], status: status(was, now[i]) }
          })
          return {
            info: {
              id: run.id,
              set: run.set,
              setName: SETS[run.set].name,
              independent: SETS[run.set].independent,
              source: run.source,
              sourceName: SOURCES[run.source],
              at: run.at,
              speakers: new Set(run.rows.map((r) => r.speakerId).filter(Boolean)).size,
              mine: Boolean(run.mine),
              before: summarize(cases),
              now: summarize(cases.map((c) => ({ ...c, cause: undefined, ...c.now }))),
              fixed: cases.filter((c) => c.status === 'fixed').length,
              broken: cases.filter((c) => c.status === 'broken').length,
            },
            cases,
          }
        }),
      )
      // Mặc định mở lần chấm đáng tin nhất: bộ độc lập, ưu tiên giọng người thật.
      const order = Object.keys(SOURCES)
      const best = list
        .filter((r) => r.info.independent)
        .sort(
          (a, b) =>
            order.indexOf(a.info.source) - order.indexOf(b.info.source) || b.info.at - a.info.at,
        )[0]
      const open = list.find((r) => r.info.id === wanted) || best || list[0]
      return {
        runs: list.map((r) => r.info),
        best: best?.info.id ?? null,
        run: open?.info.id ?? null,
        cases: open?.cases ?? [],
        e2e: saved.e2e ?? null,
        latency: saved.latency ?? null,
      }
    },
    async upload(body, actor) {
      const rows = readUpload(body)
      const marks = await gradeApart(rows.map((r) => ({ row: caseById(r.id), heard: r.heard })))
      const run = {
        id: randomUUID(),
        set: body.set,
        source: body.source,
        at: Date.now(),
        rows: rows.map((r, i) => ({ ...r, ...marks[i] })),
      }
      await write('saveQualityRun', [run, actor])
      return { id: run.id, count: rows.length }
    },
    async remove(id, actor) {
      await write('removeQualityRun', [id, actor])
      return { removed: true }
    },
  }
}
