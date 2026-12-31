// O1 Giám sát & Đo độ trễ lượt nói: Theo dõi phân vị P50/P95/P99, cơ chế chạy nháp 0,5s -> 0,7s
// kèm câu đệm trung tính đã duyệt (Mục 4.2 trang 12) và xuất chỉ số chuẩn Prometheus (/metrics).

export const APPROVED_FILLERS = [
  'Dạ, con nghe rồi ạ.',
  'Vâng, cháu đang ghi lại lời bác ạ.',
  'Dạ, cháu vẫn đang lắng nghe bác ạ.',
  'Vâng ạ, bác chờ cháu đối chiếu một chút nhé.',
]

const UNFINISHED_RE =
  /(?:\.{2,}|…|\b(?:nhung|ma|thi|voi lai|voi ca|voi|tai vi|boi vi|nen|hoac|hay la|ngoai ra|hon nua|con))\s*$/i

// Chờ dứt lời thích ứng theo Mục 4.2 trang 12:
// - Câu có/không hoặc xác minh ngắn: 0,8s
// - Câu hỏi mở (triệu chứng, đếm thuốc): 1,5s
// - Đang nói dở (kết bằng liên từ hoặc dấu lửng): 2,2s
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

export function percentiles(values) {
  if (!values.length) return { count: 0, p50: 0, p95: 0, p99: 0 }
  const sorted = [...values].sort((a, b) => a - b)
  const at = (p) =>
    sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * p) - 1))]
  return {
    count: sorted.length,
    p50: at(0.5),
    p95: at(0.95),
    p99: at(0.99),
  }
}

export function createMetricsRegistry() {
  const startedAt = Date.now()
  const httpCounts = new Map()
  const turnLatencies = []
  const firstSoundLatencies = []
  let draftStarted = 0,
    draftDropped = 0,
    fillerPlayed = 0,
    fillerCursor = 0,
    urgentTriggered = 0,
    deviceIngested = 0,
    audioEncrypted = 0,
    audioDecrypted = 0,
    audioShredded = 0

  function recordHttp(method, route, status) {
    const key = `${method} ${route} ${status}`
    httpCounts.set(key, (httpCounts.get(key) || 0) + 1)
  }

  function recordFirstSound(ms, { fillerUsed = false } = {}) {
    if (!Number.isFinite(ms) || ms < 0) return
    firstSoundLatencies.push(Math.max(1, Math.round(ms)))
    if (firstSoundLatencies.length > 1000) firstSoundLatencies.shift()
    if (fillerUsed) fillerPlayed++
  }

  function recordTurn(
    ms,
    { urgent = false, interruptedDraft = false, firstSoundMs, fillerUsed } = {},
  ) {
    turnLatencies.push(Math.max(1, Math.round(ms)))
    if (turnLatencies.length > 1000) turnLatencies.shift()
    draftStarted++
    if (interruptedDraft) draftDropped++
    if (typeof fillerUsed === 'boolean') {
      if (fillerUsed) fillerPlayed++
    } else if (ms > 600) {
      fillerPlayed++
    }
    if (Number.isFinite(firstSoundMs)) recordFirstSound(firstSoundMs, { fillerUsed: false })
    if (urgent) urgentTriggered++
  }

  function currentDraftThresholdMs() {
    if (draftStarted < 10) return 500
    return draftDropped / draftStarted > 0.3 ? 700 : 500
  }

  function nextFiller() {
    const line = APPROVED_FILLERS[fillerCursor % APPROVED_FILLERS.length]
    fillerCursor++
    return line
  }

  function snapshot(extra = {}) {
    const lat = percentiles(turnLatencies)
    const firstSound = percentiles(firstSoundLatencies)
    const dropRate = draftStarted ? Number(((draftDropped / draftStarted) * 100).toFixed(1)) : 0
    return {
      uptimeSec: Math.floor((Date.now() - startedAt) / 1000),
      latencyMs: lat,
      firstSoundMs: firstSound,
      draftEngine: {
        silenceThresholdMs: currentDraftThresholdMs(),
        endOfSpeechWaitMs: { yesNo: 800, openQuestion: 1500, unfinished: 2200 },
        fillerDelayMs: 600,
        draftStarted,
        draftDropped,
        dropRatePct: dropRate,
        fillerPlayed,
        sampleFiller: APPROVED_FILLERS[fillerCursor % APPROVED_FILLERS.length],
      },
      counters: {
        urgentTriggered,
        deviceIngested,
        audioEncrypted,
        audioDecrypted,
        audioShredded,
      },
      ...extra,
    }
  }

  function toPrometheus(extra = {}) {
    const snap = snapshot(extra)
    const lines = [
      '# HELP careloop_uptime_seconds Thoi gian hoat dong cua may chu CareLoop',
      '# TYPE careloop_uptime_seconds gauge',
      `careloop_uptime_seconds ${snap.uptimeSec}`,
      '# HELP careloop_turn_latency_p50_ms Do tre xu ly trung vi P50 cua luot hoi thoai',
      '# TYPE careloop_turn_latency_p50_ms gauge',
      `careloop_turn_latency_p50_ms ${snap.latencyMs.p50}`,
      '# HELP careloop_turn_latency_p95_ms Do tre xu ly P95 cua luot hoi thoai',
      '# TYPE careloop_turn_latency_p95_ms gauge',
      `careloop_turn_latency_p95_ms ${snap.latencyMs.p95}`,
      '# HELP careloop_first_sound_p50_ms Do tre tieng dau tien trung vi P50 (muc tieu < 800ms)',
      '# TYPE careloop_first_sound_p50_ms gauge',
      `careloop_first_sound_p50_ms ${snap.firstSoundMs.p50}`,
      '# HELP careloop_first_sound_p95_ms Do tre tieng dau tien P95 (muc tieu < 1000ms)',
      '# TYPE careloop_first_sound_p95_ms gauge',
      `careloop_first_sound_p95_ms ${snap.firstSoundMs.p95}`,
      '# HELP careloop_fillers_played_total So lan phat cau dem trung tinh sau 600ms',
      '# TYPE careloop_fillers_played_total counter',
      `careloop_fillers_played_total ${snap.draftEngine.fillerPlayed}`,
      '# HELP careloop_turn_total Tong so luot hoi thoai da xu ly',
      '# TYPE careloop_turn_total counter',
      `careloop_turn_total ${snap.latencyMs.count}`,
      '# HELP careloop_draft_silence_threshold_ms Nguong im lang chay nhap thich ung (500ms hoac 700ms)',
      '# TYPE careloop_draft_silence_threshold_ms gauge',
      `careloop_draft_silence_threshold_ms ${snap.draftEngine.silenceThresholdMs}`,
      '# HELP careloop_urgent_alerts_total Tong so canh bao khan da kich hoat',
      '# TYPE careloop_urgent_alerts_total counter',
      `careloop_urgent_alerts_total ${urgentTriggered}`,
      '# HELP careloop_audio_clips_encrypted_total So doan ghi am da ma hoa AES-256-GCM vao kho D3',
      '# TYPE careloop_audio_clips_encrypted_total counter',
      `careloop_audio_clips_encrypted_total ${audioEncrypted}`,
      '# HELP careloop_audio_keys_shredded_total So khoa OpenBao C3 da huy',
      '# TYPE careloop_audio_keys_shredded_total counter',
      `careloop_audio_keys_shredded_total ${audioShredded}`,
      '# HELP careloop_device_readings_total So luot nhan du lieu tu may do / dong ho thong minh',
      '# TYPE careloop_device_readings_total counter',
      `careloop_device_readings_total ${deviceIngested}`,
    ]
    if (extra.outboxPending !== undefined) {
      lines.push(
        '# HELP careloop_outbox_pending So su kien dang cho trong bang outbox',
        '# TYPE careloop_outbox_pending gauge',
        `careloop_outbox_pending ${extra.outboxPending}`,
      )
    }
    if (extra.stages) {
      lines.push(
        '# HELP careloop_stage_ms Thoi gian tung cong doan cua luot hoi thoai trong 7 ngay',
        '# TYPE careloop_stage_ms gauge',
      )
      for (const { key, count, p50, p95 } of extra.stages)
        if (count)
          lines.push(
            `careloop_stage_ms{stage="${key}",quantile="0.5"} ${p50}`,
            `careloop_stage_ms{stage="${key}",quantile="0.95"} ${p95}`,
          )
    }
    for (const { key, state } of extra.services || [])
      lines.push(`careloop_service_up{service="${key}",state="${state}"} ${state === 'ok' ? 1 : 0}`)
    lines.push(
      '# HELP careloop_http_requests_total Tong so HTTP request theo route va ma trang thai',
    )
    lines.push('# TYPE careloop_http_requests_total counter')
    for (const [k, count] of httpCounts) {
      const [method, route, status] = k.split(' ')
      lines.push(
        `careloop_http_requests_total{method="${method}",route="${route}",status="${status}"} ${count}`,
      )
    }
    return lines.join('\n') + '\n'
  }

  return {
    recordHttp,
    recordTurn,
    recordFirstSound,
    nextFiller,
    incDevice: () => {
      deviceIngested++
    },
    incAudioSeal: () => {
      audioEncrypted++
    },
    incAudioOpen: () => {
      audioDecrypted++
    },
    incAudioShred: () => {
      audioShredded++
    },
    snapshot,
    toPrometheus,
  }
}
