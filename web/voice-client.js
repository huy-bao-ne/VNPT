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
    stopRequested = false
  const controller = new AbortController()
  const signal = controller.signal
  function release() {
    clearTimeout(timer)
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
      const r = await checked(
        await fetch('/api/voice/stt?' + new URLSearchParams(recordOptions), {
          method: 'POST',
          headers: { 'Content-Type': 'audio/wav' },
          body,
          signal,
        }),
      )
      const { transcript, recording } = await r.json()
      if (!signal.aborted) onText(transcript, recording)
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
      status(
        recordOptions.local === 'yes'
          ? 'Đang ghi cục bộ · Bấm micro để dừng.'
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
  let url
  const abort = () => {
    controller.abort()
    player.pause()
    if (url) URL.revokeObjectURL(url)
  }
  player.onended = () => {
    if (url) URL.revokeObjectURL(url)
    if (!controller.signal.aborted) done()
  }
  player.onerror = () => {
    if (url) URL.revokeObjectURL(url)
    if (!controller.signal.aborted) failed('Trình duyệt không phát được âm thanh.')
  }
  const payload = {
    ...(target.caseId
      ? { caseId: target.caseId }
      : { callId: target.id, version: target.turns.length }),
    ...(options.region ? { region: options.region } : {}),
    ...(options.speed ? { speed: options.speed } : {}),
  }
  async function start() {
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
      url = URL.createObjectURL(blob)
      player.src = url
      await player.play()
    } catch (e) {
      if (url) URL.revokeObjectURL(url)
      if (!controller.signal.aborted) failed(e.message)
    }
  }
  return { abort, start }
}
