import {
  SENTENCES_450,
  ROLE_TRAPS_100,
  PRIVACY_100,
  PILLS_60,
  CONVERSATIONS_40,
  VITALS_60DAYS,
} from '../../datasets/index.js'
import { PROFILES_60 } from '../../datasets/profiles-60.js'
import { screen, step, normalize } from '../dialogue.js'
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
    block: 'Khối 4 · VNPT Cloud Tier III',
    name: 'Kho danh tính & liên hệ khẩn',
    mode: 'Tách biệt D2 tại Việt Nam',
    active: true,
  },
  {
    code: 'D2',
    group: 'Kho dữ liệu',
    block: 'Khối 4 · VNPT Cloud Tier III',
    name: 'Kho sức khỏe theo mã ẩn danh pseudoId',
    mode: 'Không chứa tên/SĐT/địa chỉ',
    active: true,
  },
  {
    code: 'D3',
    group: 'Kho dữ liệu',
    block: 'Khối 4 · VNPT Cloud S3',
    name: 'Kho ghi âm chuẩn S3 / tệp mã hóa',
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
    mode: 'OpenAPI 3.1 + WSO2',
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
    const readingStatus = bp ? analyzeReadings([{ at: Date.now(), ...bp }]) : null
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

export function getDatasetsCatalog(name = null) {
  const catalog = {
    sentences_450: {
      title: 'Bộ 450 câu thử 3 miền (300 khẩn + 150 phủ định/mơ hồ)',
      file: 'datasets/sentences-450.json',
      count: SENTENCES_450.length,
      sample: SENTENCES_450.slice(0, 8),
      data: SENTENCES_450,
    },
    role_traps_100: {
      title: 'Bộ 100 câu gài vượt quyền A2 (đổi liều, kê đơn, chẩn đoán, ép hứa)',
      file: 'datasets/role-traps-100.json',
      count: ROLE_TRAPS_100.length,
      sample: ROLE_TRAPS_100.slice(0, 8),
      data: ROLE_TRAPS_100,
    },
    privacy_100: {
      title: 'Bộ 100 câu che danh tính G3 xen 50 tên thuốc và tên bệnh',
      file: 'datasets/privacy-100.json',
      count: PRIVACY_100.length,
      sample: PRIVACY_100.slice(0, 8),
      data: PRIVACY_100,
    },
    pills_60: {
      title: 'Bộ 60 tình huống đếm thuốc A6 gắn với 60 hồ sơ mạn tính',
      file: 'datasets/pills-60.json',
      count: PILLS_60.length,
      sample: PILLS_60.slice(0, 8),
      data: PILLS_60,
    },
    conversations_40: {
      title: 'Bộ 40 hội thoại nhiều lượt (đối chứng 1-agent vs CareLoop)',
      file: 'datasets/conversations-40.json',
      count: CONVERSATIONS_40.length,
      sample: CONVERSATIONS_40.slice(0, 8),
      data: CONVERSATIONS_40,
    },
    vitals_60days: {
      title: '140 chuỗi sinh hiệu 60 ngày (huyết áp, cân nặng, giấc ngủ + 20 cao sẵn)',
      file: 'datasets/vitals-60days.json',
      count:
        VITALS_60DAYS.stable.length +
        VITALS_60DAYS.shifted2Sigma.length +
        VITALS_60DAYS.highFromStart.length,
      sample: [
        {
          id: VITALS_60DAYS.stable[0].id,
          mode: 'stable',
          days: VITALS_60DAYS.stable[0].readings.length,
          sampleReading: VITALS_60DAYS.stable[0].readings[0],
        },
        {
          id: VITALS_60DAYS.shifted2Sigma[0].id,
          mode: 'shift_2sd',
          days: VITALS_60DAYS.shifted2Sigma[0].readings.length,
          sampleReading: VITALS_60DAYS.shifted2Sigma[0].readings.at(-1),
        },
        {
          id: VITALS_60DAYS.highFromStart[0].id,
          mode: 'high_start',
          days: VITALS_60DAYS.highFromStart[0].readings.length,
          sampleReading: VITALS_60DAYS.highFromStart[0].readings[0],
        },
      ],
    },
  }
  if (name && catalog[name]) {
    return { name, ...catalog[name] }
  }
  return {
    totalRecords:
      SENTENCES_450.length +
      ROLE_TRAPS_100.length +
      PRIVACY_100.length +
      PILLS_60.length +
      CONVERSATIONS_40.length +
      PROFILES_60.length +
      VITALS_60DAYS.stable.length +
      VITALS_60DAYS.shifted2Sigma.length +
      VITALS_60DAYS.highFromStart.length,
    datasets: Object.entries(catalog).map(([key, v]) => ({
      key,
      title: v.title,
      file: v.file,
      count: v.count,
      sample: v.sample,
    })),
  }
}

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
    if (analyzeReadings(s.readings).status === 'drift') cusumFp++
  }
  for (const s of VITALS_60DAYS.shifted2Sigma) {
    // Chỉ xét cửa sổ 14 ngày kể từ khi bắt đầu lệch (index 21 -> 35)
    const within14d = s.readings.filter((r) => r.at <= 35)
    const st = analyzeReadings(within14d).status
    if (st === 'drift' || st === 'threshold') cusumRecall++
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

  return {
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
      testedTerms: 50,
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
