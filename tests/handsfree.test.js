import test from 'node:test'
import assert from 'node:assert/strict'
import { recordVoice, pauseForTurn } from '../web/voice-client.js'

test('Rảnh tay: hai lượt, khoảng nghỉ ngắn, im lặng và hủy giữa câu', async (t) => {
  const original = new Map()
  function replace(target, key, value) {
    const d = Object.getOwnPropertyDescriptor(target, key)
    original.set(key, () => (d ? Object.defineProperty(target, key, d) : delete target[key]))
    Object.defineProperty(target, key, { configurable: true, value })
  }
  t.after(() => {
    for (const undo of original.values()) undo()
  })
  let rms = 0,
    time = 0,
    opens = 0,
    requests = 0,
    tracksStopped = 0
  const track = {
    enabled: true,
    readyState: 'live',
    stop() {
      tracksStopped++
    },
  }
  const stream = { getAudioTracks: () => [track], getTracks: () => [track] }
  replace(navigator, 'mediaDevices', {
    getUserMedia: async () => {
      opens++
      return stream
    },
  })
  replace(
    globalThis,
    'AudioContext',
    class {
      createMediaStreamSource() {
        return { connect() {} }
      }
      createAnalyser() {
        return { getFloatTimeDomainData: (a) => a.fill(rms) }
      }
      async close() {}
    },
  )
  replace(
    globalThis,
    'MediaRecorder',
    class {
      start() {
        this.state = 'recording'
      }
      stop() {
        this.state = 'inactive'
        this.onstop()
      }
    },
  )
  replace(
    globalThis,
    'OfflineAudioContext',
    class {
      async decodeAudioData() {
        return { length: 480000, getChannelData: () => new Float32Array(480000) }
      }
    },
  )
  replace(globalThis, 'performance', { now: () => time })
  replace(globalThis, 'fetch', async (url, options) => {
    assert.match(url, /retain=no/)
    assert.equal(track.enabled, false)
    requests++
    return Response.json({ transcript: 'câu ' + requests })
  })
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] })
  function tick(n, level) {
    rms = level
    for (let i = 0; i < n; i++) {
      time += 100
      t.mock.timers.tick(100)
    }
  }
  const session = {},
    results = [],
    errors = []
  function make() {
    return recordVoice(
      (s) => results.push(s),
      (e) => errors.push(e),
      () => {},
      { session, retain: 'no', autoStopMs: 1500 },
    )
  }
  for (let i = 0; i < 2; i++) {
    await make().start()
    assert.ok(track.enabled)
    tick(5, 0.08)
    tick(9, 0)
    assert.ok(track.enabled)
    tick(4, 0.09)
    tick(18, 0)
    await new Promise((resolve) => setImmediate(resolve))
    assert.equal(track.enabled, false)
  }
  assert.deepEqual(results, ['câu 1', 'câu 2'])
  assert.equal(opens, 1)
  await make().start()
  tick(151, 0)
  assert.equal(errors.length, 1)
  const r = make()
  await r.start()
  tick(6, 0.1)
  r.abort()
  tick(30, 0)
  assert.equal(requests, 2)
  let playing = true,
    interrupts = 0
  const changes = []
  const overlap = recordVoice(
    (s) => results.push(s),
    (e) => errors.push(e),
    () => {},
    {
      session,
      retain: 'no',
      autoStopMs: 1500,
      isSpeaking: () => playing,
      duck: (v) => changes.push(v),
      interrupt: () => {
        playing = false
        interrupts++
      },
    },
  )
  await overlap.start()
  tick(160, 0.01)
  assert.ok(track.enabled, 'Không hết thời gian khi trợ lý đang nói')
  tick(1, 0.08)
  tick(7, 0.005)
  assert.equal(interrupts, 0, 'Không ngắt khi tiếng vọng yếu đi')
  assert.deepEqual(changes, [true, false])
  tick(7, 0.09)
  assert.equal(interrupts, 1)
  assert.ok(track.enabled, 'Không tắt micro khi ngắt giọng AI')
  tick(18, 0)
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(requests, 3)
  assert.equal(results[2], 'câu 3')
  assert.equal(opens, 1)
  assert.equal(tracksStopped, 0)
  assert.equal(track.enabled, false)

  session.speaker = true
  playing = true
  let quiet = false
  const speaker = recordVoice(
    (s) => results.push(s),
    (e) => errors.push(e),
    () => {},
    {
      session,
      retain: 'no',
      isSpeaking: () => playing,
      autoStopMs: pauseForTurn('ask'),
      // Loa ngoài: micro vẫn mở, tiếng loa lọt vào không được coi là người bệnh.
      outputLevel: () => (quiet ? 0 : 0.2),
      duck: (v) => (quiet = v),
      interrupt: () => interrupts++,
    },
  )
  await speaker.start()
  assert.equal(track.enabled, true)
  for (let i = 0; i < 60; i++) tick(1, quiet ? 0.004 : 0.18)
  assert.equal(interrupts, 1, 'Tiếng vọng tắt theo loa nên không được ngắt')
  assert.equal(quiet, false)
  playing = false
  tick(2, 0.15)
  tick(4, 0)
  assert.equal(track.enabled, true)
  tick(5, 0.08)
  tick(7, 0)
  assert.equal(track.enabled, true)
  tick(5, 0.08)
  // Người này hay ngừng giữa câu (ở các lượt trước) nên được chờ lâu hơn mức gốc 950 ms.
  tick(11, 0)
  assert.equal(track.enabled, true)
  tick(5, 0)
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(results[3], 'câu 4')
  assert.equal(requests, 4)
  assert.equal(errors.length, 1)
})

test('Khoảng nghỉ cho câu xác nhận, lời kể và người nói chậm', () => {
  assert.equal(pauseForTurn('callback'), 650)
  assert.equal(pauseForTurn('ask'), 950)
  assert.equal(pauseForTurn('clarify', true), 1200)
  assert.equal(pauseForTurn('follow', true), 1500)
})
