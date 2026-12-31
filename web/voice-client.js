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

// Rảnh tay dùng âm thanh thô, chưa có bản chép lời để đoán câu hoàn chỉnh.
export function pauseForTurn(phase, slow = false) {
  const short = ['callback', 'clarify'].includes(phase)
  return slow ? (short ? 1200 : 1500) : short ? 650 : 950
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
    voicedFrames = 0,
    idleTimer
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
    stop()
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
      const ctx = new OfflineAudioContext(1, 1, 16000)
      const audio = await ctx.decodeAudioData(await new Blob(chunks).arrayBuffer())
      if (audio.length < 3200) throw unclear('Câu quá ngắn. Hãy thử lại.')
      const offset = Math.floor(trimMs * 16)
      if (audio.length - offset < 3200) throw unclear('Chưa nghe rõ. Bác thử nói lại nhé.')
      const body = wav(
        audio.getChannelData(0).subarray(offset, Math.min(offset + 480000, Math.ceil(endMs * 16))),
      )
      if (signal.aborted) return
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
          headers: { 'Content-Type': 'audio/wav', ...clientHeaders },
          body,
          signal,
        }),
      )
      const { transcript, recording } = await r.json()
      if (!signal.aborted) onText(transcript, recording, { interruptedDraft, speechEnd, pauseMs })
    } catch (e) {
      if (!signal.aborted) onError(e.message, e.code)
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
        stream.getAudioTracks().forEach((t) => {
          t.enabled = !(session.speaker && recordOptions.isSpeaking?.())
        })
        if (typeof AudioContext === 'undefined') throw Error('Không hỗ trợ')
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
      const started = performance.now()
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
          if (session) {
            if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {})
          }
          let outputActive = Boolean(session && recordOptions.isSpeaking?.())
          let ducked = false,
            firstVoice = 0,
            noise = 0.006
          let silentSince = 0,
            draftActive = false
          vadTimer = setInterval(
            () => {
              if (signal.aborted || stopRequested) return
              analyser.getFloatTimeDomainData(buf)
              let sum = 0
              for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i]
              const rms = Math.sqrt(sum / buf.length)
              const now = performance.now()
              const playing = session && recordOptions.isSpeaking?.()
              // Không để đuôi âm của loa trở thành đầu câu tiếp theo.
              if (session && !spoke && outputActive && !playing) {
                voicedFrames = 0
                ducked = false
                listenFrom = now + (session.speaker ? 200 : 100)
                status('Chuẩn bị nghe…')
              }
              outputActive = playing
              if (session?.speaker && playing) return
              if (now < listenFrom) return
              if (session && !playing && !spoke && !idleTimer) {
                if (session.speaker)
                  stream.getAudioTracks().forEach((t) => {
                    t.enabled = true
                  })
                // Có bộ giám sát cuộc gọi thì nó hỏi lại, micro cứ tiếp tục nghe.
                idleTimer = setTimeout(() => {
                  if (!spoke && !signal.aborted) stop()
                }, recordOptions.idleMs ?? 15000)
                if (recordOptions.isSpeaking) status('Đến lượt bác nói · Tự gửi khi bác ngừng nói')
              }
              // Lower playback briefly before accepting an interruption. Echo should
              // fade with the speaker; the caller's voice should remain audible.
              const threshold = playing ? Math.max(ducked ? 0.018 : 0.032, noise * 2.6) : 0.018
              if (rms > threshold) {
                if (!voicedFrames) firstVoice = now
                voicedFrames++
              } else {
                if (playing && !ducked) noise = 0.9 * noise + 0.1 * Math.min(rms, 0.018)
                if (ducked) recordOptions.duck?.(false)
                ducked = false
                voicedFrames = 0
              }
              if (playing && !spoke && voicedFrames === 2) {
                ducked = true
                recordOptions.duck?.(true)
              }
              if (voicedFrames && (!session || spoke || voicedFrames >= (playing ? 5 : 2))) {
                if (session && !spoke) {
                  if (playing) recordOptions.interrupt?.()
                  trimMs = Math.max(
                    0,
                    firstVoice - started - (playing ? 180 : 320),
                    listenFrom - started,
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
                silentSince = 0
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
                if (elapsed >= autoStopMs) {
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
  async function start() {
    if (options.enableFiller) {
      fillerTimer = setTimeout(triggerFiller, options.fillerDelayMs ?? 600)
    }
    try {
      const r = await checked(
        await fetch('/api/voice/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...clientHeaders },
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
      player.onplaying = () => {
        if (controller.signal.aborted) return
        reportFirstSound(fillerUsed)
        options.onAnswer?.()
      }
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
  function duck(quiet) {
    player.volume = fillerPlayer.volume = quiet ? 0.12 : 1
  }
  return { abort, start, duck }
}
