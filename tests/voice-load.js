// Exercise the SmartVoice adapter offline. Simulated network delay is artificial.
import { smartVoice } from '../src/voice.js'
import { wav } from '../web/voice-client.js'
import assert from 'node:assert/strict'
import { setTimeout as sleep } from 'node:timers/promises'
const audio = Buffer.from(wav(new Float32Array(16000)))
const keys = {}
for (const type of ['STT', 'TTS'])
  for (const field of ['TOKEN_ID', 'TOKEN_KEY', 'ACCESS_TOKEN'])
    keys['VNPT_' + type + '_' + field] = 'fixture'
const voice = smartVoice(keys, async (url) => {
  await sleep(25)
  if (typeof url !== 'string') return new Response(audio)
  const object = url.includes('/stt-')
    ? { transcript: 'Hôm nay tôi khỏe.' }
    : { code: 'success', playlist: [{ audio_link: 'https://idg-obs.vnpt.vn/test.wav' }] }
  return Response.json({ message: 'IDG-00000000', object })
})
const stats = { stt: [], tts: [] }
const start = performance.now()
async function run(kind, count) {
  let i = 0
  await Promise.all(
    Array.from({ length: count }, async () => {
      while (i < 1000) {
        const id = i++,
          t = performance.now()
        if (kind === 'stt')
          assert.equal((await voice.transcribe(audio)).transcript, 'Hôm nay tôi khỏe.')
        else assert.deepEqual(await voice.synthesize('Lượt thử số ' + id), audio)
        stats[kind].push(performance.now() - t)
      }
    }),
  )
}
await Promise.all([run('stt', 6), run('tts', 4)])
const duration = performance.now() - start
for (const key in stats) {
  const list = stats[key].sort((a, b) => a - b)
  console.log(key, {
    samples: list.length,
    p50: Math.round(list[499]),
    p95: Math.round(list[949]),
    p99: Math.round(list[989]),
  })
}
console.log({
  mock: true,
  delayPerRequestMs: 25,
  durationMs: Math.round(duration),
  ...voice.info(),
})
