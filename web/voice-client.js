export const APPROVED_FILLERS = [
  'Dạ, con nghe rồi ạ.',
  'Vâng, cháu đang ghi lại lời bác ạ.',
  'Dạ, cháu vẫn đang lắng nghe bác ạ.',
  'Vâng ạ, bác chờ cháu đối chiếu một chút nhé.',
]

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
async function checked(response) {
  if (!response.ok) throw Error((await response.json()).error)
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
  const controller = new AbortController()
  const signal = controller.signal
  function release() {
    clearTimeout(timer)
    clearInterval(vadTimer)
    if (audioCtx) {
      audioCtx.close().catch(() => {})
      audioCtx = null
    }
    stream?.getTracks().forEach((t) => t.stop())
  }
  function stop() {
    stopRequested = true
    if (recorder?.state === 'recording') recorder.stop()
    release()
  }
  function abort() {
    controller.abort()
    stop()
  }
  async function finish(chunks) {
    release()
    if (signal.aborted) return
    status(
      recordOptions.local === 'yes'
        ? 'Đang xử lý âm thanh cục bộ…'
        : 'Đang nhận dạng bằng VNPT SmartVoice…',
    )
    try {
      const ctx = new OfflineAudioContext(1, 1, 16000)
      const audio = await ctx.decodeAudioData(await new Blob(chunks).arrayBuffer())
      if (audio.length < 3200) throw Error('Câu quá ngắn. Hãy thử lại.')
      const body = wav(audio.getChannelData(0).subarray(0, 480000))
      if (recordOptions.onWav) {
        if (!signal.aborted) recordOptions.onWav(new Blob([body], { type: 'audio/wav' }))
        return
      }
      const query = new URLSearchParams()
      for (const k of ['id', 'version', 'retain', 'local']) {
        if (recordOptions[k] !== undefined) query.set(k, String(recordOptions[k]))
      }
      const r = await checked(
        await fetch('/api/voice/stt?' + query, {
          method: 'POST',
          headers: { 'Content-Type': 'audio/wav' },
          body,
          signal,
        }),
      )
      const { transcript, recording } = await r.json()
      if (!signal.aborted) onText(transcript, recording, { interruptedDraft })
    } catch (e) {
      if (!signal.aborted) onError(e.message)
    }
  }
  async function start() {
    try {
      status('Đang xin quyền dùng micro…')
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true },
      })
      if (signal.aborted) return release()
      if (stopRequested) {
        release()
        onError('Chưa ghi âm. Bấm lại để nói.')
        return
      }
      recorder = new MediaRecorder(stream)
      const chunks = []
      recorder.ondataavailable = (e) => chunks.push(e.data)
      recorder.onstop = () => finish(chunks)
      recorder.onerror = () => {
        abort()
        onError('Lỗi ghi âm.')
      }
      recorder.start()
      const autoStopMs = Number(recordOptions.autoStopMs) || 0
      const draftMs = Number(recordOptions.draftMs) || 500
      if (autoStopMs > 0 && typeof AudioContext !== 'undefined') {
        try {
          audioCtx = new AudioContext()
          const source = audioCtx.createMediaStreamSource(stream)
          const analyser = audioCtx.createAnalyser()
          analyser.fftSize = 512
          source.connect(analyser)
          const buf = new Float32Array(analyser.fftSize)
          let spoke = false,
            silentSince = 0,
            draftActive = false
          vadTimer = setInterval(() => {
            if (signal.aborted || stopRequested) return
            analyser.getFloatTimeDomainData(buf)
            let sum = 0
            for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i]
            const rms = Math.sqrt(sum / buf.length)
            const now = performance.now()
            if (rms > 0.018) {
              spoke = true
              if (draftActive) {
                interruptedDraft = true
                draftActive = false
                status('Bác cứ nói tiếp đi ạ…')
              }
              silentSince = 0
            } else if (spoke) {
              if (!silentSince) silentSince = now
              const elapsed = now - silentSince
              if (!draftActive && elapsed >= draftMs) {
                draftActive = true
                status(`Đang chuẩn bị nháp (${(draftMs / 1000).toFixed(1)}s)…`)
              }
              if (elapsed >= autoStopMs) stop()
            }
          }, 100)
        } catch {}
      }
      status(
        recordOptions.local === 'yes'
          ? 'Đang ghi cục bộ · Bấm micro để dừng.'
          : autoStopMs > 0
            ? `Đang nghe · tự dừng sau ${(autoStopMs / 1000).toFixed(1)}s im lặng (hoặc bấm micro).`
            : 'Đang ghi âm · Bấm micro để gửi đến VNPT (tối đa 30 giây).',
      )
      timer = setTimeout(stop, 29500)
    } catch {
      release()
      if (!signal.aborted) onError('Không mở được micro. Kiểm tra quyền trình duyệt.')
    }
  }
  return { stop, abort, start }
}
export function playVoice(target, done, failed, options = {}) {
  const controller = new AbortController()
  const player = new Audio()
  const fillerPlayer = new Audio()
  let url,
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
  const abort = () => {
    controller.abort()
    stopFiller()
    player.pause()
    if (url) {
      URL.revokeObjectURL(url)
      url = null
    }
  }
  player.onended = () => {
    if (url) {
      URL.revokeObjectURL(url)
      url = null
    }
    if (!controller.signal.aborted) done()
  }
  player.onerror = () => {
    if (url) {
      URL.revokeObjectURL(url)
      url = null
    }
    if (!controller.signal.aborted) failed('Trình duyệt không phát được âm thanh.')
  }
  const payload = {
    ...(target.caseId
      ? { caseId: target.caseId }
      : { callId: target.id, version: target.turns.length }),
    ...(options.region ? { region: options.region } : {}),
    ...(options.speed ? { speed: options.speed } : {}),
  }
  async function triggerFiller() {
    if (controller.signal.aborted || firstSoundReported) return
    try {
      const r = await fetch('/api/voice/filler', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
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
        reportFirstSound(true)
        await fillerPlayer.play().catch(() => {})
      } else {
        const j = await r.json().catch(() => ({}))
        fillerUsed = true
        options.onFiller?.(j.text || caption)
        reportFirstSound(true)
      }
    } catch {}
  }
  async function start() {
    if (options.enableFiller) {
      fillerTimer = setTimeout(triggerFiller, options.fillerDelayMs ?? 600)
    }
    try {
      const r = await checked(
        await fetch('/api/voice/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify(payload),
        }),
      )
      const blob = await r.blob()
      if (controller.signal.aborted) return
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
      if (controller.signal.aborted) return
      url = URL.createObjectURL(blob)
      player.src = url
      reportFirstSound(fillerUsed)
      await player.play()
    } catch (e) {
      stopFiller()
      if (url) {
        URL.revokeObjectURL(url)
        url = null
      }
      if (!controller.signal.aborted) failed(e.message)
    }
  }
  return { abort, start }
}
