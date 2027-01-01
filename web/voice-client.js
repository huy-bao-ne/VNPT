import { bargeDetector, envelopeOf, noiseFloor } from './barge-in.js'
import { isThinking, micFeatures, paceOf, speechGate, voicedness } from './vad.js'

// Trang điện thoại thêm dòng nhận diện để máy chủ dùng phiên của người bệnh.
export const clientHeaders = {}
export const APPROVED_FILLERS = [
  'Dạ, con nghe rồi ạ.',
  'Vâng, cháu đang ghi lại lời bác ạ.',
  'Dạ, cháu vẫn đang lắng nghe bác ạ.',
  'Vâng ạ, bác chờ cháu đối chiếu một chút nhé.',
]

// Câu dừng ở từ nối, như “bác đang đau ngực và…”, cho thấy người bệnh ngừng khi chưa nói xong.
const CUT_RE =
  /(?:\.{2,}|…|(?:^|\s)(?:nhưng|nhưng mà|thì|và|với lại|vì|tại|nên|hoặc|hay là|ngoài ra|hơn nữa|bị|đang|rất|của|là)\.?)\s*$/i
export const isUnfinished = (text) => CUT_RE.test(String(text || '').normalize('NFC'))
const UNFINISHED_RE =
  /(?:\.{2,}|…|\b(?:nhung|ma|thi|voi lai|voi ca|voi|tai vi|boi vi|nen|hoac|hay la|ngoai ra|hon nua|con))\s*$/i

export function endOfSpeechWaitMs(phase = 'ask', partialText = '') {
  const norm = String(partialText || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replaceAll('đ', 'd')
    .trim()
  if (norm && UNFINISHED_RE.test(norm)) return 2200
  if (['verify', 'callback', 'clarify'].includes(phase)) return 800
  return 1500
}

// Chờ bao lâu rồi coi là đã nói xong. Lời nghe được trong lúc chờ sẽ rút ngắn hoặc kéo dài mức này.
export function pauseForTurn(phase, slow = false) {
  const short = ['callback', 'clarify'].includes(phase)
  return slow ? (short ? 1200 : 1500) : short ? 650 : 950
}

// Sau 300 ms im lặng thì nhận dạng luôn phần đã nói, không đợi hết khoảng chờ.
const LISTEN_AHEAD_MS = 300
const MAX_AHEAD = 3
export function waitAfter(transcript, turn, base, slow = false) {
  if (turn === 'urgent') return 0
  if (isThinking(transcript)) return base + 1500
  if (isUnfinished(transcript)) return base + 700
  return turn === 'done' ? Math.min(base, slow ? 900 : 500) : base
}

export function wav(samples) {
  const buffer = new ArrayBuffer(44 + samples.length * 2),
    view = new DataView(buffer)
  const put = (offset, s) => [...s].forEach((c, i) => view.setUint8(offset + i, c.charCodeAt(0)))
  put(0, 'RIFF')
  view.setUint32(4, buffer.byteLength - 8, true)
  put(8, 'WAVEfmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, 16000, true)
  view.setUint32(28, 32000, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  put(36, 'data')
  view.setUint32(40, samples.length * 2, true)
  samples.forEach((s, i) => view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, s)) * 32767, true))
  return buffer
}
const unclear = (message) => Object.assign(Error(message), { code: 'unclear' })
// Lỗi thiết bị cần báo rõ, vì micro hỏng không có nghĩa là người bệnh im lặng.
const MIC_ERRORS = {
  NotAllowedError: 'denied',
  SecurityError: 'denied',
  NotFoundError: 'missing',
  OverconstrainedError: 'missing',
  NotReadableError: 'lost',
  AbortError: 'lost',
}
async function checked(response) {
  if (!response.ok) {
    const { error } = await response.json()
    throw response.status === 422 ? unclear(error) : Error(error)
  }
  return response
}
export function recordVoice(onText, onError, status, recordOptions = {}) {
  let recorder,
    stream,
    timer,
    vadTimer,
    audioCtx,
    stopRequested = false,
    interruptedDraft = false
  const session = recordOptions.session
  let spoke = false,
    // Lúc người bệnh thật sự ngừng nói và khoảng chờ để chắc chắn đã nói xong.
    speechEnd = 0,
    pauseMs = 0,
    trimMs = 0,
    endMs = Infinity,
    listenFrom = 0,
    playedUntil = -Infinity,
    voicedFrames = 0,
    idleTimer,
    dataReady = null,
    barged = null,
    // Bản nhận dạng sớm đang chạy cho đoạn im lặng hiện tại.
    early = null,
    earlyCount = 0
  const controller = new AbortController()
  const signal = controller.signal
  function release() {
    clearTimeout(timer)
    clearInterval(vadTimer)
    clearTimeout(idleTimer)
    if (audioCtx) {
      audioCtx.close().catch(() => {})
      audioCtx = null
    }
    stream?.getTracks().forEach((t) => {
      if (session?.stream === stream) t.enabled = false
      else t.stop()
    })
  }
  function stop() {
    stopRequested = true
    if (!recorder && !signal.aborted) {
      controller.abort()
      release()
      onError('Đã hủy yêu cầu micro. Bác có thể chọn câu mẫu hoặc gõ chữ.')
      return
    }
    if (recorder?.state === 'recording') recorder.stop()
    release()
  }
  function abort() {
    controller.abort()
    early?.controller.abort()
    stop()
  }
  async function encode(chunks, until) {
    const ctx = new OfflineAudioContext(1, 1, 16000)
    const audio = await ctx.decodeAudioData(await new Blob(chunks).arrayBuffer())
    if (audio.length < 3200) throw unclear('Câu quá ngắn. Hãy thử lại.')
    const offset = Math.floor(trimMs * 16)
    if (audio.length - offset < 3200) throw unclear('Chưa nghe rõ. Bác thử nói lại nhé.')
    return wav(
      audio.getChannelData(0).subarray(offset, Math.min(offset + 480000, Math.ceil(until * 16))),
    )
  }
  async function transcribe(body, requestSignal) {
    const query = new URLSearchParams()
    for (const k of ['id', 'version', 'retain', 'local'])
      if (recordOptions[k] !== undefined) query.set(k, String(recordOptions[k]))
    const r = await checked(
      await fetch('/api/voice/stt?' + query, {
        method: 'POST',
        headers: { 'Content-Type': 'audio/wav', ...clientHeaders },
        body,
        signal: requestSignal,
      }),
    )
    return r.json()
  }
  // Nhận dạng trước trong lúc còn chờ xem người bệnh có nói tiếp không.
  function listenAhead(chunks, started, silentSince) {
    earlyCount++
    const own = { controller: new AbortController(), from: performance.now(), to: 0, result: null }
    early = own
    own.done = (async () => {
      await new Promise((resolve) => {
        dataReady = resolve
        recorder.requestData()
      })
      const body = await encode(chunks.slice(), silentSince - started + 300)
      own.result = await transcribe(body, own.controller.signal)
      return own.result
    })().finally(() => {
      own.to = performance.now()
    })
    own.done.catch((e) => {
      own.error = e
    })
  }
  function dropEarly() {
    early?.controller.abort()
    early = null
  }
  async function finish(chunks) {
    if (signal.aborted) return
    release()
    if (session && !spoke)
      return onError('Chưa nghe rõ. Bác có thể bật lại chế độ rảnh tay.', 'idle')
    status(
      recordOptions.local === 'yes'
        ? 'Đang xử lý âm thanh cục bộ…'
        : 'Đang nhận dạng bằng VNPT SmartVoice…',
    )
    try {
      const ahead = early
      let out = null
      if (ahead)
        out = await ahead.done.catch((e) => {
          // Nghe không ra chữ thì nghe lại cũng vậy, còn lỗi mạng thì thử lại một lần.
          if (e.code === 'unclear') throw e
          return null
        })
      if (signal.aborted) return
      if (!out) {
        const body = await encode(chunks, endMs)
        if (signal.aborted) return
        if (recordOptions.onWav) return recordOptions.onWav(new Blob([body], { type: 'audio/wav' }))
        out = await transcribe(body, signal)
      }
      // Phần nhận dạng chạy trong lúc chờ không cộng hai lần vào thời gian chờ.
      const overlap = ahead?.result
        ? Math.max(0, Math.min(ahead.to, speechEnd + pauseMs) - ahead.from)
        : 0
      if (!signal.aborted)
        onText(out.transcript, out.recording, {
          interruptedDraft,
          speechEnd,
          pauseMs: Math.max(0, pauseMs - overlap),
          ...(barged || {}),
        })
    } catch (e) {
      if (!signal.aborted) onError(e.message, e.code, barged || {})
    }
  }
  async function start() {
    try {
      if (!session?.stream) status('Đang xin quyền dùng micro…')
      stream =
        session?.stream ||
        (await navigator.mediaDevices.getUserMedia({
          audio: {
            channelCount: 1,
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        }))
      if (signal.aborted) return release()
      recordOptions.onMic?.('on')
      const mic = micFeatures(stream.getAudioTracks()[0])
      recordOptions.onFeatures?.(mic)
      // Máy không lọc được tiếng vọng thì coi như đang dùng loa ngoài, để không nghe nhầm chính trợ lý.
      if (session && mic.echo === 'off') session.speaker = true
      for (const t of stream.getAudioTracks()) {
        t.onmute = () => recordOptions.onMic?.('muted')
        t.onunmute = () => recordOptions.onMic?.('on')
        t.onended = () => recordOptions.onMic?.('lost')
      }
      if (stopRequested) {
        release()
        onError('Chưa ghi âm. Bấm lại để nói.')
        return
      }
      if (session) {
        if (!stream.getAudioTracks().some((t) => t.readyState === 'live'))
          throw Object.assign(Error('Micro đã ngắt.'), { name: 'AbortError' })
        session.stream = stream
        // Micro mở cả khi trợ lý đang đọc, để nghe được lời nói chen.
        stream.getAudioTracks().forEach((t) => {
          t.enabled = true
        })
        if (typeof AudioContext === 'undefined') throw Error('Không hỗ trợ')
      }
      recorder = new MediaRecorder(stream)
      const chunks = []
      recorder.ondataavailable = (e) => {
        chunks.push(e.data)
        dataReady?.()
        dataReady = null
      }
      recorder.onstop = () => finish(chunks)
      recorder.onerror = () => {
        abort()
        onError('Lỗi ghi âm.')
      }
      recorder.start()
      const started = performance.now()
      const autoStopMs = Number(recordOptions.autoStopMs) || 0
      const draftMs = Number(recordOptions.draftMs) || 500
      if (autoStopMs > 0 && typeof AudioContext !== 'undefined') {
        try {
          audioCtx = new AudioContext()
          const source = audioCtx.createMediaStreamSource(stream)
          const analyser = audioCtx.createAnalyser()
          // Cần khoảng 40 ms âm thanh mới đủ hai nhịp rung của giọng trầm.
          analyser.fftSize = audioCtx.sampleRate > 24000 ? 2048 : 1024
          source.connect(analyser)
          const buf = new Float32Array(analyser.fftSize)
          const gate = speechGate()
          const pace = paceOf(session ? (session.gaps ||= []) : [])
          if (session) {
            if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {})
          }
          let outputActive = Boolean(session && recordOptions.isSpeaking?.())
          const noise = noiseFloor(session?.noise)
          const barge = bargeDetector({ speaker: session?.speaker, echo: session?.echo })
          let firstVoice = 0
          let silentSince = 0,
            draftActive = false
          vadTimer = setInterval(
            () => {
              if (signal.aborted || stopRequested) return
              let confirmed = false
              analyser.getFloatTimeDomainData(buf)
              let sum = 0
              // Độ to chỉ tính trên khoảng 10 ms mới nhất để phản ứng nhanh như trước.
              for (let i = buf.length - 512; i < buf.length; i++) sum += buf[i] * buf[i]
              const rms = Math.sqrt(sum / 512)
              const now = performance.now()
              const playing = session && recordOptions.isSpeaking?.()
              // Không để đuôi âm của loa trở thành đầu câu tiếp theo.
              if (session && !spoke && outputActive && !playing) {
                voicedFrames = 0
                playedUntil = now
                listenFrom = now + (session.speaker ? 400 : 150)
                status('Chuẩn bị nghe…')
              }
              outputActive = playing
              if (session && playing && !spoke) {
                // Giữa các chữ loa có chỗ nghỉ, nên vẫn đo được tiếng ồn nền trong lúc đọc.
                session.noise = noise.push(now, rms)
                const act = barge.push({
                  t: now,
                  mic: rms,
                  out: recordOptions.outputLevel?.() ?? 0,
                  floor: noise.level,
                })
                session.echo = barge.echo
                if (act === 'probe') recordOptions.duck?.(true)
                if (act === 'reject') recordOptions.duck?.(false)
                if (act !== 'confirm') return
                confirmed = true
                // Người bệnh đang nói: bỏ hẳn câu cũ và giữ lại cả phần đầu câu của họ.
                barged = { barged: true, ...(recordOptions.interrupt?.(barge.onset) || {}) }
                firstVoice = barge.onset
                voicedFrames = 5
              }
              const floor = noise.push(now, rms)
              if (session) session.noise = floor
              if (session && !playing && !spoke && !idleTimer) {
                // Có bộ giám sát cuộc gọi thì nó hỏi lại, micro cứ tiếp tục nghe.
                idleTimer = setTimeout(() => {
                  if (!spoke && !signal.aborted) stop()
                }, recordOptions.idleMs ?? 15000)
                if (recordOptions.isSpeaking) status('Đến lượt bác nói · Tự gửi khi bác ngừng nói')
              }
              // Quạt hoặc tivi chạy đều thì nâng ngưỡng, để vẫn nhận ra lúc người bệnh ngừng nói.
              const tone = rms > 0.006 ? voicedness(buf, audioCtx.sampleRate || 48000) : null
              if (gate.push({ t: now, rms, floor, tone }) || confirmed) {
                if (!voicedFrames) firstVoice = now
                voicedFrames++
              } else voicedFrames = 0
              // Ngay sau khi trợ lý đọc xong, loa còn vang: chỉ nhận khi tiếng nói kéo dài qua đoạn đó.
              const settled = now >= listenFrom
              if (voicedFrames && (!session || spoke || (settled && voicedFrames >= 2))) {
                if (session && !spoke) {
                  trimMs = Math.max(
                    0,
                    firstVoice - started - (barged ? 180 : 320),
                    barged ? 0 : playedUntil + 100 - started,
                  )
                  clearTimeout(timer)
                  timer = setTimeout(stop, Math.max(1, 29500 - (now - firstVoice)))
                  status('Đang nghe bác nói…')
                  recordOptions.onVoice?.()
                }
                spoke = true
                if (draftActive) {
                  interruptedDraft = true
                  draftActive = false
                  status('Bác cứ nói tiếp đi ạ…')
                }
                if (silentSince) pace.resumed(now - silentSince)
                silentSince = 0
                // Nói tiếp rồi thì bản nhận dạng sớm đã cũ.
                dropEarly()
              } else if (spoke) {
                if (!silentSince) silentSince = now
                const elapsed = now - silentSince
                if (!draftActive && elapsed >= draftMs) {
                  draftActive = true
                  status(
                    session
                      ? 'Bác có thể nói tiếp…'
                      : `Đang chuẩn bị nháp (${(draftMs / 1000).toFixed(1)}s)…`,
                  )
                }
                if (
                  session &&
                  !early &&
                  elapsed >= LISTEN_AHEAD_MS &&
                  earlyCount < MAX_AHEAD &&
                  recordOptions.local !== 'yes' &&
                  !recordOptions.onWav &&
                  recorder.requestData
                )
                  listenAhead(chunks, started, silentSince)
                const heard = early?.result
                const needMs = heard
                  ? waitAfter(
                      heard.transcript,
                      heard.turn,
                      pace.wait(autoStopMs),
                      recordOptions.slow,
                    )
                  : pace.wait(autoStopMs)
                if (elapsed >= needMs) {
                  // Giữ 300 ms cuối để không cắt mất âm nhẹ ở cuối câu.
                  if (session) endMs = silentSince - started + 300
                  speechEnd = silentSince
                  pauseMs = elapsed
                  stop()
                }
              }
            },
            session && recordOptions.isSpeaking ? 50 : 100,
          )
        } catch {
          if (session) {
            abort()
            onError('Không thể tự nhận biết lúc bác nói xong. Bác dùng chế độ từng câu nhé.')
            return
          }
        }
      }
      status(
        session
          ? 'Đến lượt bác nói · Tự gửi khi bác ngừng nói'
          : recordOptions.local === 'yes'
            ? 'Đang ghi cục bộ · Bấm micro để dừng.'
            : autoStopMs > 0
              ? `Đang nghe · tự dừng sau ${(autoStopMs / 1000).toFixed(1)}s im lặng (hoặc bấm micro).`
              : 'Đang ghi âm · Bấm micro để gửi đến VNPT (tối đa 30 giây).',
      )
      timer = setTimeout(stop, session && recordOptions.isSpeaking ? 90000 : 29500)
    } catch (e) {
      if (signal.aborted) return release()
      abort()
      if (MIC_ERRORS[e?.name]) recordOptions.onMic?.(MIC_ERRORS[e.name])
      onError('Không mở được micro. Kiểm tra quyền trình duyệt.')
    }
  }
  return { stop, abort, start }
}
export function playVoice(target, done, failed, options = {}) {
  const controller = new AbortController()
  const player = new Audio()
  const fillerPlayer = new Audio()
  // Lời của cuộc gọi được xin theo từng câu: câu đầu phát ngay, câu sau tải sẵn trong lúc đó.
  const split = Boolean(target.turns)
  const loads = []
  let part = options.from || 0,
    parts = 1,
    ducked = false,
    envelope = null,
    answered = false,
    fillerUrl,
    fillerTimer,
    fillerPlaying = false,
    fillerUsed = false,
    firstSoundReported = false
  const startedAt = performance.now()
  const reportFirstSound = (usedFiller) => {
    if (firstSoundReported) return
    firstSoundReported = true
    options.onFirstSound?.({
      firstSoundMs: Math.max(1, Math.round(performance.now() - startedAt)),
      fillerUsed: usedFiller,
    })
  }
  const stopFiller = () => {
    clearTimeout(fillerTimer)
    fillerPlaying = false
    fillerPlayer.pause()
    if (fillerUrl) {
      URL.revokeObjectURL(fillerUrl)
      fillerUrl = null
    }
  }
  const release = () => {
    for (const load of loads) load?.then(({ url }) => URL.revokeObjectURL(url)).catch(() => {})
    loads.length = 0
  }
  const abort = () => {
    controller.abort()
    stopFiller()
    player.pause()
    release()
  }
  const fail = (e) => {
    stopFiller()
    release()
    if (!controller.signal.aborted) failed(e.message)
  }
  player.onended = () => {
    if (controller.signal.aborted) return
    if (part + 1 < parts) {
      part++
      return play().catch(fail)
    }
    release()
    done()
  }
  player.onerror = () => fail(Error('Trình duyệt không phát được âm thanh.'))
  player.onplaying = () => {
    if (controller.signal.aborted || answered) return
    answered = true
    reportFirstSound(fillerUsed)
    options.onAnswer?.()
  }
  const payload = {
    ...(target.check
      ? { check: true }
      : target.turns
        ? // Cuộc gọi đã mở ca cũng có caseId, nhưng điện thoại phải đọc lời của trợ lý.
          { callId: target.id, version: target.turns.length }
        : { caseId: target.caseId }),
    ...(options.region ? { region: options.region } : {}),
    ...(options.speed ? { speed: options.speed } : {}),
  }
  async function triggerFiller() {
    if (controller.signal.aborted || firstSoundReported) return
    try {
      const r = await fetch('/api/voice/filler', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...clientHeaders },
        signal: controller.signal,
        body: JSON.stringify({
          ...(options.region ? { region: options.region } : {}),
          ...(options.speed ? { speed: options.speed } : {}),
        }),
      })
      if (!r.ok || controller.signal.aborted || firstSoundReported) return
      const ct = r.headers.get('content-type') || ''
      const rawCaption = r.headers.get('x-careloop-filler-text')
      const caption = rawCaption ? decodeURIComponent(rawCaption) : APPROVED_FILLERS[0]
      if (ct.includes('audio/')) {
        const blob = await r.blob()
        if (controller.signal.aborted || firstSoundReported) return
        fillerUsed = true
        fillerPlaying = true
        options.onFiller?.(caption)
        fillerUrl = URL.createObjectURL(blob)
        fillerPlayer.src = fillerUrl
        fillerPlayer.onplaying = () => {
          if (fillerPlaying) reportFirstSound(true)
        }
        await fillerPlayer.play().catch(() => {})
      } else {
        const j = await r.json().catch(() => ({}))
        fillerUsed = true
        options.onFiller?.(j.text || caption)
      }
    } catch {}
  }
  function load(i) {
    return (loads[i] ||= (async () => {
      const ask = async () =>
        checked(
          await fetch('/api/voice/tts', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...clientHeaders },
            signal: controller.signal,
            body: JSON.stringify({ ...payload, ...(split ? { part: i } : {}) }),
          }),
        )
      // Câu sau bị lỗi thì thử lại một lần, vì người bệnh đang nghe dở.
      const r = await ask().catch((e) => {
        if (!i || controller.signal.aborted) throw e
        return ask()
      })
      const blob = await r.blob()
      const level = options.trackLevel
        ? await envelopeOf(await blob.arrayBuffer()).catch(() => null)
        : null
      return {
        url: URL.createObjectURL(blob),
        level,
        parts: Number(r.headers?.get('x-careloop-parts')) || 1,
      }
    })())
  }
  async function play() {
    const sound = await load(part)
    if (controller.signal.aborted) return
    envelope = sound.level
    player.src = sound.url
    if (!ducked) await player.play()
  }
  async function start() {
    if (options.enableFiller) {
      fillerTimer = setTimeout(triggerFiller, options.fillerDelayMs ?? 600)
    }
    try {
      const first = await load(part)
      if (controller.signal.aborted) return
      parts = first.parts
      for (let i = part + 1; i < parts; i++) load(i).catch(() => {})
      clearTimeout(fillerTimer)
      // Nếu câu đệm đang phát, chờ kết thúc nhẹ tối đa 1,4 giây để không bị cắt ngang câu
      if (fillerPlaying && !fillerPlayer.ended && !fillerPlayer.paused) {
        await new Promise((resolve) => {
          const t = setTimeout(resolve, 1400)
          fillerPlayer.onended = fillerPlayer.onerror = () => {
            clearTimeout(t)
            resolve()
          }
        })
      }
      stopFiller()
      if (!controller.signal.aborted) await play()
    } catch (e) {
      // Trình duyệt hủy lệnh phát khi trợ lý tạm im để nghe, đó không phải lỗi.
      if (e?.name === 'AbortError' && ducked) return
      fail(e)
    }
  }
  // Tạm im để nghe người bệnh. Nếu hóa ra chỉ là tiếng vọng thì đọc tiếp đúng chỗ dừng.
  function duck(quiet) {
    if (ducked === quiet) return
    ducked = quiet
    if (quiet) {
      player.pause()
      fillerPlayer.pause()
    } else if (!controller.signal.aborted && player.src) player.play().catch(() => {})
  }
  return {
    abort,
    start,
    duck,
    // Loa đang phát to cỡ nào, để phân biệt tiếng vọng với tiếng người bệnh.
    // Chưa đo được tệp thì coi như đang phát to, để không dừng nhầm.
    level: () =>
      ducked || player.paused
        ? 0
        : !envelope
          ? 0.2
          : // Chỗ to nhất trong 60 ms vừa qua, vì micro chỉ được xem mỗi 50 ms một lần.
            Math.max(
              ...[-2, -1, 0, 1].map((i) => envelope[Math.floor(player.currentTime * 50) + i] || 0),
            ),
    get part() {
      return part
    },
    // Câu cuối, thường là câu hỏi, chưa được đọc tới nửa thì coi như chưa nghe hết.
    get unheard() {
      const last = part >= parts - 1
      return !last || !(player.duration > 0) || player.currentTime < player.duration / 2
    },
  }
}
