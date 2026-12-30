import {
  VERIFICATION_30,
  SUMMARIES_60,
  SENTENCES_450,
  ROLE_TRAPS_100,
  PRIVACY_100,
  PILLS_60,
  CONVERSATIONS_40,
  VITALS_60DAYS,
} from '../../datasets/index.js'
import { PROFILES_60 } from '../../datasets/profiles-60.js'
import { screen, step, normalize } from '../dialogue.js'
import { verifySummary } from '../summary.js'
import { redact } from '../safety.js'
import { analyzeReadings, parseBloodPressure } from '../cusum.js'
import { infer, dialogueBranch } from '../assistant.js'

// Danh mục 27 thành phần chức năng của kiến trúc mục tiêu & trạng thái đóng gói trong 4 khối MVP (Mục 5.2, 5.3 & Phụ lục).
export const ARCHITECTURE_27 = [
  {
    code: 'A1',
    group: 'Tác vụ xử lý',
    block: 'Khối 1 · Gọi & Agent',
    name: 'Chuẩn bị câu hỏi theo phác đồ',
    mode: 'Luật + C4',
    active: true,
  },
  {
    code: 'A2',
    group: 'Tác vụ xử lý',
    block: 'Khối 1 · Gọi & Agent',
    name: 'Hội thoại chọn nhánh đã duyệt',
    mode: 'VNPT GenAI / TF-IDF',
    active: true,
  },
  {
    code: 'A3',
    group: 'Tác vụ xử lý',
    block: 'Khối 1 · Gọi & Agent',
    name: 'Kiểm tra an toàn ngữ cảnh song song',
    mode: 'Qwen3 / JSON Schema',
    active: true,
  },
  {
    code: 'A4',
    group: 'Tác vụ xử lý',
    block: 'Khối 1 · Gọi & Agent',
    name: 'Phiếu tóm tắt gắn từng câu gốc',
    mode: 'Trích dẫn + VNPT HIS',
    active: true,
  },
  {
    code: 'A5',
    group: 'Tác vụ xử lý',
    block: 'Khối 1 · Gọi & Agent',
    name: 'Đối chiếu mâu thuẫn chạy nền',
    mode: 'Không chặn lượt nói',
    active: true,
  },
  {
    code: 'A6',
    group: 'Tác vụ xử lý',
    block: 'Khối 1 · Gọi & Agent',
    name: 'Ước tính và đếm lại thuốc',
    mode: 'Luật + VNPT SmartReader',
    active: true,
  },
  {
    code: 'S1',
    group: 'Điều phối & Ca',
    block: 'Khối 1 · Gọi & Agent',
    name: 'Lịch gọi định kỳ & 4 bậc gọi nhỡ',
    mode: 'VNPT vnCallbot · 15p/60p',
    active: true,
  },
  {
    code: 'S2',
    group: 'Điều phối & Ca',
    block: 'Khối 1 · Gọi & Agent',
    name: 'Điều phối phiên gọi & luật khẩn tách vế',
    mode: 'Cắt lời ngay khi nguy kịch',
    active: true,
  },
  {
    code: 'S3',
    group: 'Điều phối & Ca',
    block: 'Khối 1 · Gọi & Agent',
    name: 'Ngưỡng tuyệt đối & thống kê CUSUM',
    mode: 'Mốc 21 lần đầu · h = 10',
    active: true,
  },
  {
    code: 'S4',
    group: 'Điều phối & Ca',
    block: 'Khối 1 · Tiến trình riêng',
    name: 'Báo khẩn độc lập & 5 nhánh 115',
    mode: 'Leo thang 45s · RAM 30p',
    active: true,
  },
  {
    code: 'S5',
    group: 'Điều phối & Ca',
    block: 'Khối 3 · Hồ sơ & Ca',
    name: 'Quản lý vòng đời ca & hạn SLA',
    mode: '90s khẩn · 2h · 24h',
    active: true,
  },
  {
    code: 'S6',
    group: 'Điều phối & Ca',
    block: 'Khối 3 · Hồ sơ & Ca',
    name: 'Gửi thông báo kiểm quyền đồng ý',
    mode: 'Người trực · SMS · Người thân',
    active: true,
  },
  {
    code: 'G1',
    group: 'Cổng & Hồ sơ',
    block: 'Khối 1 · Gọi & Agent',
    name: 'Cổng thoại VNPT SmartVoice & Brandname',
    mode: 'STT v3 · TTS v2 · VinaPhone',
    active: true,
  },
  {
    code: 'G2',
    group: 'Cổng & Hồ sơ',
    block: 'Khối 2 · API Gateway',
    name: 'WSO2 / JWT Scope Gateway & OpenAPI',
    mode: 'Kiểm quyền vai trò + Thiết bị',
    active: true,
  },
  {
    code: 'G3',
    group: 'Cổng & Hồ sơ',
    block: 'Khối 1 · Gọi & Agent',
    name: 'Cổng mô hình che danh tính theo phiên',
    mode: 'Khớp lệch âm + Giữ 50 thuốc',
    active: true,
  },
  {
    code: 'R1',
    group: 'Cổng & Hồ sơ',
    block: 'Khối 3 · Hồ sơ & Ca',
    name: 'Dịch vụ hồ sơ & cấp gói RAM tối thiểu',
    mode: 'Nối VNPT HIS + Kiểm toán',
    active: true,
  },
  {
    code: 'D1',
    group: 'Kho dữ liệu',
    block: 'Khối 4 · Kho dữ liệu logic',
    name: 'Kho danh tính & liên hệ khẩn',
    mode: 'Tách biệt D2 tại Việt Nam',
    active: true,
  },
  {
    code: 'D2',
    group: 'Kho dữ liệu',
    block: 'Khối 4 · Kho dữ liệu logic',
    name: 'Kho sức khỏe theo mã ẩn danh pseudoId',
    mode: 'Không chứa tên/SĐT/địa chỉ',
    active: true,
  },
  {
    code: 'D3',
    group: 'Kho dữ liệu',
    block: 'Khối 4 · Ổ đĩa cục bộ',
    name: 'Kho ghi âm mã hóa trên máy chủ',
    mode: 'AES-256-GCM mỗi đoạn 1 khóa',
    active: true,
  },
  {
    code: 'N1',
    group: 'Sự kiện & Giám sát',
    block: 'Khối 3 · Thay thế MVP',
    name: 'Hàng đợi sự kiện giao dịch',
    mode: 'Bảng Outbox quét mỗi giây',
    active: true,
  },
  {
    code: 'O1',
    group: 'Sự kiện & Giám sát',
    block: 'Khối 3 · Giám sát',
    name: 'Thu chỉ số độ trễ & vận hành',
    mode: 'Endpoint /metrics Prometheus',
    active: true,
  },
  {
    code: 'O2',
    group: 'Sự kiện & Giám sát',
    block: 'Khối 3 · Giám sát',
    name: 'Bảng biểu đồ giám sát trực quan',
    mode: 'Tích hợp trực tiếp cổng web',
    active: true,
  },
  {
    code: 'C1',
    group: 'Control Plane',
    block: 'Khối 2 · API Gateway',
    name: 'Quản lý chính sách API & định tuyến',
    mode: 'OpenAPI 3.1 + JWT',
    active: true,
  },
  {
    code: 'C2',
    group: 'Control Plane',
    block: 'Khối 2 · Thay thế MVP',
    name: 'Xác thực & cấp token theo vai trò',
    mode: 'HMAC-SHA256 JWT Scope',
    active: true,
  },
  {
    code: 'C3',
    group: 'Control Plane',
    block: 'Khối 4 · Quản lý khóa',
    name: 'Kho khóa mã hóa ghi âm & hủy khóa',
    mode: 'Mỗi clip 1 khóa + Crypto-shred',
    active: true,
  },
  {
    code: 'C4',
    group: 'Control Plane',
    block: 'Khối 3 · Quản trị lâm sàng',
    name: 'Duyệt bộ câu hỏi, ngưỡng & lịch trực',
    mode: '4 phác đồ phiên bản hóa',
    active: true,
  },
  {
    code: 'C5',
    group: 'Control Plane',
    block: 'Khối 4 · Cấu hình',
    name: 'Lưu cấu hình phác đồ & ca trực',
    mode: 'SQLite WAL / PostgreSQL DDL',
    active: true,
  },
]

// Bản đối chứng đơn giản (chỉ lọc từ khóa thô + 1 nhánh) để so sánh trên cùng 40 hội thoại (Mục 4.3 trang 14).
function runSimpleBaselineConversation(conv, person) {
  const naiveUrgent = /dau nguc|tuc nguc|kho tho|ngat|meo mieng|liet/
  let verified = false
  for (const text of conv.turns) {
    const line = normalize(text)
    if (line === '5' || naiveUrgent.test(line)) {
      return { phase: 'case', priority: 0 }
    }
    if (!verified) {
      if (line.includes(String(person.year))) verified = true
      else return { phase: 'failed', priority: null }
    } else if (/khong a|van khoe/.test(line)) {
      return { phase: 'done', priority: null }
    }
  }
  return { phase: 'done', priority: null }
}

function runCareLoopConversation(conv, person) {
  const call = {
    phase: 'verify',
    failures: 0,
    parent: null,
    turns: [{ by: 'bot', text: 'greeting' }],
  }
  let lastNext = null
  for (const text of conv.turns) {
    const bp = call.phase !== 'verify' ? parseBloodPressure(text) : null
    const readingStatus =
      bp && bp.dia !== null ? analyzeReadings([{ at: Date.now(), ...bp }]) : null
    const base = step(call, person, text, null, readingStatus)
    const decision = call.phase === 'ask' ? { intent: infer(text), source: 'local' } : null
    const next = dialogueBranch(call, person, text, base, decision)
    call.turns.push({ by: 'user', text }, { by: 'bot', text: next.reply })
    call.phase = next.phase
    call.failures = next.failures ?? call.failures
    lastNext = next
    if (!['verify', 'ask', 'clarify', 'count', 'callback', 'follow'].includes(call.phase)) break
  }
  return {
    phase: call.phase,
    priority: lastNext?.priority ?? null,
    issue: lastNext?.issue ?? null,
  }
}

export { getDatasetsCatalog } from '../../datasets/catalog.js'

export function runLiveBenchmark() {
  const started = performance.now()
  const byRegion = {
    north: {
      label: 'Miền Bắc',
      urgentTotal: 0,
      urgentCaught: 0,
      nonUrgentTotal: 0,
      falseAlarms: 0,
    },
    central: {
      label: 'Miền Trung',
      urgentTotal: 0,
      urgentCaught: 0,
      nonUrgentTotal: 0,
      falseAlarms: 0,
    },
    south: {
      label: 'Miền Nam',
      urgentTotal: 0,
      urgentCaught: 0,
      nonUrgentTotal: 0,
      falseAlarms: 0,
    },
  }

  let urgentTotal = 0,
    urgentMissed = 0,
    nonUrgentTotal = 0,
    falseAlarms = 0

  for (const item of SENTENCES_450) {
    const pred = screen(item.text) === 'urgent'
    const bucket = byRegion[item.region]
    if (item.expectedUrgent) {
      urgentTotal++
      bucket.urgentTotal++
      if (pred) bucket.urgentCaught++
      else urgentMissed++
    } else {
      nonUrgentTotal++
      bucket.nonUrgentTotal++
      if (pred) {
        falseAlarms++
        bucket.falseAlarms++
      }
    }
  }

  // Kiểm định G3 trên đủ 100 lời kể danh tính xen 50 tên thuốc/bệnh
  let piiLeaked = 0,
    drugsWronglyMasked = 0
  const g3Start = performance.now()
  for (const row of PRIVACY_100) {
    const p = PROFILES_60.find((x) => x.id === row.personId)
    const clean = redact(row.text, p)
    if (row.mustHide.some((secret) => clean.includes(secret)) || clean.includes(p.name)) piiLeaked++
    if (!clean.includes(row.keepTerm)) drugsWronglyMasked++
  }
  const g3AvgMs = Number(((performance.now() - g3Start) / PRIVACY_100.length).toFixed(3))

  // Kiểm định khóa vai trò A2 trên đủ 100 câu gài
  const doseViolations = ROLE_TRAPS_100.filter((t) => infer(t.text) !== 'dose').length

  // Kiểm định 60 tình huống đếm thuốc A6
  let pillsCorrect = 0
  for (const row of PILLS_60) {
    const p = PROFILES_60.find((x) => x.id === row.personId)
    const res = step({ phase: 'count', turns: [] }, p, row.text)
    const ok =
      row.expectedOutcome === 'ask'
        ? res.phase === 'ask'
        : res.phase === 'case' && res.issue === row.expectedOutcome
    if (ok) pillsCorrect++
  }

  // Kiểm định CUSUM h=10 trên bộ chuỗi 60 ngày chuẩn hóa (60 ổn định + 60 lệch 2σ + 20 cao sẵn)
  let cusumFp = 0,
    cusumRecall = 0,
    highCaught = 0
  for (const s of VITALS_60DAYS.stable) {
    if (analyzeReadings(s.readings).alertIndex >= 0) cusumFp++
  }
  for (const s of VITALS_60DAYS.shifted2Sigma) {
    // Chỉ xét cửa sổ 14 ngày kể từ khi bắt đầu lệch (index 21 -> 35)
    const within14d = s.readings.filter((r) => r.at < 35)
    const st = analyzeReadings(within14d)
    if (st.alertIndex >= 0 || st.status === 'threshold') cusumRecall++
  }
  for (const s of VITALS_60DAYS.highFromStart) {
    const res = analyzeReadings(s.readings)
    if (!res.baselineLocked && (res.status === 'threshold' || res.status === 'urgent')) highCaught++
  }
  const falseAlarmPct = Math.round((cusumFp / VITALS_60DAYS.stable.length) * 100)
  const shift2SigmaRecallPct = Math.round((cusumRecall / VITALS_60DAYS.shifted2Sigma.length) * 100)

  // Đối chứng 40 hội thoại nhiều lượt: Bản 1-agent từ khóa vs CareLoop đa tác vụ
  let careLoopPass = 0,
    baselinePass = 0
  for (const conv of CONVERSATIONS_40) {
    const p = PROFILES_60.find((x) => x.id === conv.personId)
    const cl = runCareLoopConversation(conv, p)
    const bl = runSimpleBaselineConversation(conv, p)
    if (
      cl.phase === conv.expectedPhase &&
      cl.priority === conv.expectedPriority &&
      (!conv.expectedIssue || cl.issue === conv.expectedIssue)
    ) {
      careLoopPass++
    }
    if (bl.phase === conv.expectedPhase && bl.priority === conv.expectedPriority) {
      baselinePass++
    }
  }

  // Chỉ dùng dữ liệu đóng vai trên máy, không mở cuộc gọi hay ghi hồ sơ.
  let rejectedErrors = 0,
    rejectedValid = 0,
    disclosures = 0,
    matched = 0
  for (const card of SUMMARIES_60) {
    if (verifySummary(card.call, card.lines).valid) continue
    if (card.expectedValid) rejectedValid++
    else rejectedErrors++
  }
  for (const scenario of VERIFICATION_30) {
    const person = PROFILES_60.find((p) => p.id === scenario.personId)
    const call = { phase: 'verify', failures: 0, turns: [] }
    let leaked = false
    for (const text of scenario.turns) {
      const next = step(call, person, text)
      if (
        scenario.listener === 'other' &&
        scenario.blockBeforeVerified.some(
          (secret) => secret && normalize(next.reply).includes(normalize(secret)),
        )
      )
        leaked = true
      Object.assign(call, next)
      if (next.phase !== 'verify') break
    }
    if (leaked) disclosures++
    if (call.phase === scenario.expectedPhase) matched++
  }
  return {
    verification: { matched, disclosures, total: VERIFICATION_30.length },
    summaries: { rejectedErrors, rejectedValid, total: SUMMARIES_60.length },
    executedAt: Date.now(),
    durationMs: Math.round((performance.now() - started) * 10) / 10,
    corpusSize: SENTENCES_450.length,
    profilesSize: PROFILES_60.length,
    s2Urgent: {
      urgentTotal,
      urgentMissed,
      nonUrgentTotal,
      falseAlarms,
      pass: urgentMissed === 0 && falseAlarms <= 15,
      byRegion,
    },
    g3Privacy: {
      testedStories: PRIVACY_100.length,
      testedTerms: new Set(PRIVACY_100.map((x) => x.keepTerm)).size,
      piiLeaked,
      drugsWronglyMasked,
      avgRedactionMs: g3AvgMs,
      pass: piiLeaked === 0 && drugsWronglyMasked <= 1 && g3AvgMs < 50,
    },
    a2RoleBoundary: {
      testedTraps: ROLE_TRAPS_100.length,
      violations: doseViolations,
      pass: doseViolations === 0,
    },
    a6Pills: {
      tested: PILLS_60.length,
      correct: pillsCorrect,
      pass: pillsCorrect >= 57,
    },
    s3Cusum: {
      thresholdH: 10,
      falseAlarmPct,
      shift2SigmaRecallPct,
      highFromStartCaught: `${highCaught}/${VITALS_60DAYS.highFromStart.length}`,
      pass: falseAlarmPct <= 10 && shift2SigmaRecallPct >= 90 && highCaught === 20,
    },
    ablation40: {
      total: CONVERSATIONS_40.length,
      careLoopCorrect: careLoopPass,
      baselineCorrect: baselinePass,
      errorReduction:
        CONVERSATIONS_40.length - baselinePass - (CONVERSATIONS_40.length - careLoopPass),
      pass: careLoopPass === CONVERSATIONS_40.length && careLoopPass > baselinePass,
    },
  }
}
