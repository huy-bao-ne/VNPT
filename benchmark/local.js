// Đo bộ luật, PhoBERT và XLM-RoBERTa trên máy này: npm run benchmark:local [-- --fresh]
// Hai mô hình chạy qua AI Service. Chưa bật thì lệnh tự bật rồi tắt khi xong.
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { cpus } from 'node:os'
import { fileURLToPath } from 'node:url'
import { ruleIntent } from '../src/quality/rules.js'
import { measureAll, options, plainSamples, samples } from './lib.js'

const url = process.env.AI_SERVICE_URL || 'http://127.0.0.1:8001'
const health = () =>
  fetch(url + '/health', { signal: AbortSignal.timeout(2000) })
    .then((r) => r.json())
    .catch(() => null)
async function startService() {
  const now = await health()
  if (now) return null
  const path = (name) => fileURLToPath(new URL('../ai-service/' + name, import.meta.url))
  const python = [path('.venv/Scripts/python.exe'), path('.venv/bin/python')].find(existsSync)
  if (!python) return null
  console.log('Đang bật AI Service…')
  return spawn(python, [path('main.py')], { stdio: 'ignore', windowsHide: true })
}
async function ready() {
  for (let i = 0; i < 90; i++) {
    const h = await health()
    if (h && h.status !== 'loading') return h.ready
    await new Promise((r) => setTimeout(r, 1000))
  }
  return []
}
const ask = (path, body) =>
  fetch(url + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
  }).then((r) => (r.ok ? r.json() : Promise.reject(Error('AI Service ' + r.status))))

const given = { ...options(), rows: [...samples(), ...plainSamples()] }
// Vài câu đầu chậm do máy mới nạp mã, nên chạy nháp trước khi bấm giờ.
for (const r of samples().slice(0, 50)) if (r.answer) ruleIntent(r)
await measureAll({
  method: 'rules',
  note: 'Bộ luật đang dùng trong cuộc gọi',
  call: async (r) => {
    const { intent } = ruleIntent(r)
    return { got: intent === 'unclear' ? null : intent }
  },
  ...given,
  // Luật đổi theo mã nguồn và đo rất nhanh, nên luôn đo lại từ đầu.
  fresh: true,
})
const service = await startService()
try {
  const keys = service || (await health()) ? await ready() : []
  for (const model of ['phobert', 'xlmr']) {
    if (!keys.includes(model)) {
      console.error(`${model}: AI Service hoặc trọng số chưa sẵn sàng, xem ai-service/README.md.`)
      process.exitCode = 3
      continue
    }
    const warm = { model, question: '', answer: 'Dạ bác nghe' }
    for (let i = 0; i < 5; i++) await ask('/predict', warm)
    const { version } = await ask('/predict', warm)
    const { state } = await measureAll({
      method: model,
      note: `${version}, CPU ${cpus()[0].model.trim()}`,
      call: async ({ question, answer }) => ({ got: (await ask('/predict', { model, question, answer })).intent }), // prettier-ignore
      ...given,
    })
    if (state !== 'done') process.exitCode = 3
  }
} finally {
  service?.kill()
}
