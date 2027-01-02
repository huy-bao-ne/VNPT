// Thử nghiệm thực địa: 30 người, mỗi miền 10 người. Mỗi người thu 10 câu, làm ba việc rồi chấm điểm.
// Chỉ lưu mã người tham gia, nhóm tuổi, thiết bị và số đo. Không lưu tên, số điện thoại hay lời nói.
import { randomUUID } from 'node:crypto'
import { percentiles } from '../observability/metrics.js'
import { active } from '../clinical/phases.js'
import { summarize } from './grade.js'

const fault = (status, message) => Object.assign(Error(message), { status })
export const PER_REGION = 10
const REGIONS = { B: 'north', T: 'central', N: 'south' }
// Mã trùng với mã người đọc của bộ 300 câu thực địa, để một người chỉ có một mã.
export const CODES = Object.keys(REGIONS).flatMap((r) =>
  Array.from({ length: PER_REGION }, (_, i) => r + String(i + 1).padStart(2, '0')),
)
export const AGES = ['18-59', '60-69', '70-79', '80+']
export const DEVICES = ['phone', 'speaker', 'headset', 'laptop', 'computer']
export const NOISES = ['quiet', 'fan', 'tv', 'road', 'talker']
export const TASKS = ['auto', 'advice', 'barge']
export const RATINGS = ['hear', 'fast', 'natural', 'echo', 'easy', 'again']
const RESULTS = ['self', 'help', 'failed']

const pick = (value, list, message) => {
  if (!list.includes(value)) throw fault(400, message)
  return value
}

// call: cuộc gọi chỉ còn số đếm, không có lời nói. Xem trialCalls trong src/views.js.
// Nghe máy hoặc gọi tới mà nói được rồi kết thúc theo đúng kịch bản thì tính là hoàn thành.
export function completed(call) {
  if (!call) return null
  if (['done', 'case'].includes(call.phase)) return true
  // Cuộc gọi tư vấn do người dùng tự gác máy khi đã hỏi xong.
  return call.phase === 'ended' && !call.ring && call.spoken >= 1
}
const choose = (task, calls) =>
  task === 'auto'
    ? calls.find((c) => c.ring)
    : task === 'advice'
      ? calls.find((c) => c.advice) || calls.find((c) => !c.ring)
      : calls.find((c) => c.interrupted) || calls[0]

const rate = (right, count) => ({ right, count, rate: count ? right / count : null })

// people: câu đã chấm từ bản thu của người tham gia. trials: các phiên trải nghiệm đã lưu.
export function buildReport(people, trials) {
  const tasks = Object.fromEntries(
    TASKS.map((key) => {
      const done = trials.map((t) => t.tasks[key]).filter((x) => x?.result)
      return [
        key,
        {
          self: rate(done.filter((x) => x.result === 'self').length, done.length),
          help: done.filter((x) => x.result === 'help').length,
          failed: done.filter((x) => x.result === 'failed').length,
        },
      ]
    }),
  )
  const finished = trials.flatMap((t) => TASKS.map((k) => t.tasks[k]).filter((x) => x?.result))
  const calls = finished.filter((x) => x.call)
  const barge = trials.map((t) => t.tasks.barge).filter((x) => x?.result)
  const rated = trials.filter((t) => t.ratings)
  const times = (key) => {
    // Hai việc có thể cùng trỏ tới một cuộc gọi, chỉ tính mỗi cuộc một lần.
    const unique = new Map(calls.map((x) => [x.call.id, x.call[key]]))
    const { count, p50, p95 } = percentiles([...unique.values()].flat())
    return { count, p50, p95 }
  }
  const covered = (list, key) =>
    Object.fromEntries(
      [
        ...Map.groupBy(
          list.filter((x) => x[key]),
          (x) => x[key],
        ),
      ].map(([k, v]) => [k, v.length]),
    )
  const readers = [...new Map(people.map((c) => [c.speakerId, c])).values()]
  return {
    target: { people: CODES.length, perRegion: PER_REGION, sentences: 300 },
    readers: {
      count: readers.length,
      sentences: people.length,
      region: covered(readers, 'region'),
    },
    trials: {
      count: trials.length,
      rated: rated.length,
      region: covered(trials, 'region'),
      ageGroup: covered(trials, 'ageGroup'),
      device: covered(trials, 'device'),
    },
    voice: people.length ? summarize(people) : null,
    latency: times('totals'),
    cut: times('cuts'),
    calls: rate(calls.filter((x) => x.call.completed).length, calls.length),
    // Việc đã làm nhưng hệ thống không thấy cuộc gọi nào thì báo riêng, không tính vào tỷ lệ.
    unseen: finished.length - calls.length,
    barged: rate(barge.filter((x) => x.call?.interrupted).length, barge.length),
    tasks,
    ratings: Object.fromEntries(
      RATINGS.map((key) => {
        const marks = rated.map((t) => t.ratings[key])
        return [
          key,
          {
            count: marks.length,
            mean: marks.length ? marks.reduce((a, b) => a + b, 0) / marks.length : null,
            good: rate(marks.filter((m) => m >= 4).length, marks.length),
          },
        ]
      }),
    ),
  }
}

export function createField({ read, write, quality, ring, flush = async () => {} }) {
  const all = () => read('fieldTrials', [])
  const find = async (id) => {
    const trial = (await all()).find((t) => t.id === id)
    if (!trial) throw fault(404, 'Không có phiên này.')
    return trial
  }
  const save = async (trial, actor, action) => {
    const next = { ...trial, version: (trial.version || 0) + 1 }
    await write('saveFieldTrial', [next, actor, action])
    return next
  }
  return {
    async page() {
      const trials = await all()
      return { codes: CODES, trials, report: buildReport(await quality.people('field'), trials) }
    },
    async create(body, actor) {
      const code = pick(body?.code, CODES, 'Chọn mã người tham gia.')
      const person = Number(body.person)
      if (!Number.isSafeInteger(person) || person < 1)
        throw fault(400, 'Nhập số hồ sơ mẫu đang mở trên điện thoại.')
      const trial = {
        id: randomUUID(),
        at: Date.now(),
        code,
        region: REGIONS[code[0]],
        person,
        ageGroup: pick(body.ageGroup, AGES, 'Chọn nhóm tuổi.'),
        device: pick(body.device, DEVICES, 'Chọn thiết bị.'),
        noise: pick(body.noise, NOISES, 'Chọn môi trường.'),
        consent: pick(
          body.consent,
          ['signed', 'recorded'],
          'Chỉ bắt đầu khi người tham gia đã đồng ý.',
        ),
        tasks: {},
        ratings: null,
      }
      return save(trial, actor, 'Mở phiên')
    },
    async start(id, body, actor) {
      const task = pick(body?.task, TASKS, 'Không biết việc cần làm.')
      const trial = await find(id)
      const startedAt = Date.now()
      // Máy chủ tự gọi tới điện thoại. Gọi không được thì không ghi là đã bắt đầu.
      if (task === 'auto') await ring(trial.person)
      const tries = (trial.tasks[task]?.tries || 0) + 1
      return save(
        { ...trial, tasks: { ...trial.tasks, [task]: { startedAt, tries } } },
        actor,
        'Bắt đầu việc ' + (TASKS.indexOf(task) + 1),
      )
    },
    async finish(id, body, actor) {
      const task = pick(body?.task, TASKS, 'Không biết việc cần làm.')
      const result = pick(body.result, RESULTS, 'Chọn kết quả của việc này.')
      const trial = await find(id)
      const open = trial.tasks[task]
      if (!open) throw fault(409, 'Bấm Bắt đầu trước khi ghi kết quả.')
      await flush()
      const call = choose(
        task,
        await read('trialCalls', [trial.person, open.startedAt, open.endedAt || Date.now()]),
      )
      if (call && active.includes(call.phase) && result !== 'failed')
        throw fault(409, 'Cuộc gọi vẫn đang diễn ra. Gác máy rồi ghi kết quả.')
      return save(
        {
          ...trial,
          tasks: {
            ...trial.tasks,
            [task]: {
              ...open,
              endedAt: open.endedAt || Date.now(),
              result,
              call: call
                ? {
                    id: call.id,
                    completed: completed(call),
                    interrupted: call.interrupted,
                    totals: call.totals,
                    cuts: call.cuts,
                  }
                : null,
            },
          },
        },
        actor,
        'Ghi kết quả việc ' + (TASKS.indexOf(task) + 1),
      )
    },
    async rate(id, body, actor) {
      const trial = await find(id)
      if (!TASKS.every((k) => trial.tasks[k]?.result))
        throw fault(409, 'Ghi kết quả cả ba việc trước khi chấm điểm.')
      const ratings = Object.fromEntries(
        RATINGS.map((k) => [
          k,
          pick(Number(body?.[k]), [1, 2, 3, 4, 5], 'Chấm đủ sáu câu, mỗi câu từ 1 đến 5.'),
        ]),
      )
      return save({ ...trial, ratings, ratedAt: Date.now() }, actor, 'Chấm điểm trải nghiệm')
    },
    // Rút đồng ý: xóa phiên và mọi câu đã chấm của mã này. Bản thu nằm ngoài hệ thống phải xóa riêng.
    async withdraw(id, actor) {
      const trial = await find(id)
      await write('removeFieldTrial', [id, trial.code, actor])
      return { removed: true, code: trial.code }
    },
  }
}
