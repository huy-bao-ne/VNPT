import { createVnptSmartBot } from '../src/vnpt/smartbot.js'
import { smartVoice } from '../src/voice.js'
import { smartBotRoutes } from '../src/assistant.js'
const alternate = {
  headache: 'Tôi bị đau đầu mấy ngày nay',
  symptom: 'ngủ không ngon giấc',
  xin_chao: 'chào buổi sáng',
}
import { examples } from './smartbot-probes.js'
function mono16(b) {
  if (
    b.toString('ascii', 0, 4) !== 'RIFF' ||
    b.toString('ascii', 8, 16) !== 'WAVEfmt ' ||
    b.readUInt16LE(20) !== 1 ||
    b.readUInt16LE(34) !== 16
  )
    throw Error('WAV')
  const rate = b.readUInt32LE(24),
    channels = b.readUInt16LE(22)
  console.log(rate, 'Hz', channels, 'kênh')
  let i = 12
  while (i + 8 <= b.length && b.toString('ascii', i, i + 4) !== 'data') {
    const size = b.readUInt32LE(i + 4)
    i += 8 + size + (size % 2)
  }
  if (i + 8 > b.length || rate < 8000 || rate > 96000 || ![1, 2].includes(channels))
    throw Error('WAV')
  const n = Math.floor(Math.min(b.length - i - 8, b.readUInt32LE(i + 4)) / (2 * channels))
  const count = Math.floor((n * 16000) / rate)
  if (!count || count > 480000) throw Error('Duration')
  const out = Buffer.alloc(44 + count * 2)
  out.write('RIFF')
  out.writeUInt32LE(out.length - 8, 4)
  out.write('WAVEfmt ', 8)
  out.writeUInt32LE(16, 16)
  out.writeUInt16LE(1, 20)
  out.writeUInt16LE(1, 22)
  out.writeUInt32LE(16000, 24)
  out.writeUInt32LE(32000, 28)
  out.writeUInt16LE(2, 32)
  out.writeUInt16LE(16, 34)
  out.write('data', 36)
  out.writeUInt32LE(count * 2, 40)
  function sample(j) {
    const k = i + 8 + Math.min(j, n - 1) * channels * 2
    return channels === 1 ? b.readInt16LE(k) : (b.readInt16LE(k) + b.readInt16LE(k + 2)) / 2
  }
  for (let j = 0; j < count; j++) {
    const x = (j * rate) / 16000,
      l = Math.floor(x)
    out.writeInt16LE(Math.round(sample(l) + (sample(l + 1) - sample(l)) * (x - l)), 44 + j * 2)
  }
  return out
}
const bot = createVnptSmartBot(process.env, async (...args) => {
  const response = await fetch(...args)
  if (process.argv.includes('--frames')) {
    const lines = (await response.clone().text()).split(/\r?\n/)
    for (const line of lines) {
      try {
        const frame = JSON.parse(line.replace(/^data:\s*/, '')),
          sb = frame.object?.sb
        if (sb)
          console.log(
            'frame',
            sb.card_data_info?.status,
            typeof sb.intent_name,
            Boolean(sb.intent_name),
            Object.keys(sb).filter((k) => /intent/i.test(k)),
          )
      } catch {}
    }
  }
  return response
})
if (new URL(bot.endpoint).origin !== 'https://assistant-stream.vnpt.vn')
  throw Error('Kiểm tra địa chỉ SmartBot')
let matched = 0,
  sent = 0
const subset = process.argv.slice(2).filter((k) => Object.hasOwn(examples, k))
const labels = process.argv.includes('--all')
  ? Object.keys(smartBotRoutes)
  : subset.length
    ? subset
    : ['human']
for (const label of labels) {
  try {
    sent++
    let text = (process.argv.includes('--alternate') && alternate[label]) || examples[label]
    if (process.argv.includes('--voice')) {
      const voice = smartVoice(process.env)
      const wav = await voice.synthesize(text)
      console.log('TTS', wav.length, 'bytes')
      text = (await voice.transcribe(mono16(wav))).transcript
      console.log('STT', text)
    }
    const result = await bot.converse({ text })
    console.log(
      label,
      '→',
      result.intent?.replace(/[^a-z0-9_-]/gi, '').slice(0, 50) || 'không có nhãn',
      result.ms,
      'ms',
    )
    if (result.intent === label) matched++
  } catch (e) {
    console.error(e.cause?.code || (e.status ? e.message : e.name))
    if (e.status === 503) break
  }
}
console.log('Khớp nhãn mẫu', matched, '/', sent, '· dự kiến', labels.length)
if (matched !== labels.length) process.exitCode = 1
