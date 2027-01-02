import { pendingPlan } from './agents/dialogue-state.js'
import { recordWork } from './case-work.js'
import { erase, sweep } from './security/retention.js'
import { contextDetail } from './conversation.js'
import { parseDay, valuesOf, wellnessView } from './clinical/wellness.js'
import { randomInt } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { dirname, join } from 'node:path'
import { PROFILES_60 } from '../datasets/profiles-60.js'
import { dialogueBranch, urgentIntent } from './assistant.js'
import { normalizeSpeech } from './clinical/speech-normalizer.js'
import { describeMention } from './clinical/subject.js'
import { readFrame } from './clinical/frame.js'
import { speechIssues } from './clinical/speech-trust.js'
import {
  contextOf,
  dialect,
  greeting,
  normalize,
  question,
  settles,
  step,
  withInspection,
} from './dialogue.js'
import {
  askAgain,
  botAnswer,
  confirmed,
  plainAnswer,
  readAnswer,
  sideReply,
} from './clinical/answers.js'
import { symptomsIn } from './clinical/risk.js'
import { analyzeReadings, parseBloodPressure, estimateMedication } from './cusum.js'
import { createAudioVault, synthesizeDemoWav } from './security/audio-vault.js'
import { DEFAULT_PROTOCOLS, DEFAULT_ROSTER } from './clinical/governance.js'
import { active } from './clinical/phases.js'
import { caseCode, caseWriter } from './clinical/cases.js'
import { riskActions } from './clinical/risk-actions.js'
import { callMonitor, monitorSettings, MONITOR_SETTINGS } from './clinical/call-monitor.js'
import {
  ADDRESSES,
  MEMORY_STATUS,
  addressOf,
  factsIn,
  interpret,
  memoryKeeper,
  speakTo,
} from './clinical/memory.js'
import { composeTemplate, startOfDay } from './clinical/report.js'
import { FIELDS } from './observability/turns.js'
import { createTrace } from './agents/agent.js'
import { context, followed, learned, planned } from './agents/context.js'
import { counted, medication } from './agents/medication.js'
import { knowledge } from './agents/knowledge.js'
import { monitoring } from './agents/monitoring.js'
import { followup, reported } from './agents/followup.js'
import { emergency } from './agents/emergency.js'
import { orchestrator } from './agents/resolver.js'
import { readBoard, sizeOf } from './clinical/board.js'
import { risk } from './agents/risk.js'
import { verification } from './agents/verification.js'
import { readStyle } from './clinical/talk-style.js'
import { MEDICINE_TABLES, medicineStore } from './clinical/medicine-store.js'

export const people = PROFILES_60
export { active }
const minute = 60000
const dayMs = 86400000
const expect = (ok, message = 'Dữ liệu không hợp lệ.', status = 400) => {
  if (!ok) throw Object.assign(new Error(message), { status })
}
const msg = (by, text) => ({ by, text })
const samples = [
  ['Đau ngực, khó thở', 'Bác thấy đau tức ngực từ sáng, giờ còn hơi khó thở nữa cháu ơi.', 0],
  ['Chóng mặt', 'Mỗi lần đứng lên bác lại thấy hơi chóng mặt, phải ngồi xuống.', 1],
  ['Chân sưng bất thường', 'Chiều mang dép thấy hơi chật, bác nhìn lại thấy chân có sưng.', 1],
  ['Sắp hết thuốc', 'Bác đếm lại rồi, còn hai viên Amlodipin, tuần sau con bác mới về chở đi.', 1],
  ['Quên uống thuốc', 'Hôm qua bác quên uống thuốc, nhờ bác sĩ gọi lại nhé.', 1],
  ['Hỗ trợ tái khám', 'Bác muốn đổi lịch tái khám sang thứ sáu tuần sau.', 2],
  ['Nhắc lịch hẹn', 'Bác không nhớ ngày nào đến phòng khám nữa cháu ạ.', 2],
  ['Đề nghị gọi lại', 'Chiều bác mới về, cháu nhờ bác sĩ gọi lại cho bác nhé.', 2],
]

export function connect(path) {
  const db = new DatabaseSync(path)
  db.exec('PRAGMA busy_timeout=3000; PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;')
  return db
}

// Thời hạn chờ tiếp nhận ca khẩn trước khi báo người trực dự phòng, quản trị viên đặt được.
export const BACKUP_LIMITS = [15, 300]
function backupSeconds(db) {
  const row = db.prepare("SELECT value FROM clinical_config WHERE key='backupEscalateSec'").get()
  const sec = Number(row?.value)
  return sec >= BACKUP_LIMITS[0] && sec <= BACKUP_LIMITS[1] ? sec : DEFAULT_ROSTER.backupEscalateSec
}

// S4 leo thang khi quá hạn tiếp nhận + N1 quét bảng outbox mỗi giây thay cho NATS (Mục 5.3).
// Ca được báo khẩn lại thì tính giờ từ lần báo cuối (sự kiện raise).
export function escalate(db, now = Date.now()) {
  db.exec('BEGIN IMMEDIATE')
  try {
    const wait = backupSeconds(db)
    const since =
      "COALESCE((SELECT max(at) FROM events r WHERE r.caseId=c.id AND r.action='raise'),c.created)"
    const overdue = db
      .prepare(
        `SELECT c.id,c.person FROM cases c
      WHERE c.priority=0 AND c.status='new' AND c.created<=? AND ${since}<=?
      AND NOT EXISTS (SELECT 1 FROM events e WHERE e.caseId=c.id AND e.action='backup' AND e.at>=${since})
      ORDER BY c.created LIMIT 100`,
      )
      .all(now - wait * 1000, now - wait * 1000)
    const { event, enqueue } = caseWriter(db)
    for (const row of overdue) {
      event(row.id, now, 'backup', 'Báo người trực dự phòng và trạm y tế (mô phỏng)')
      enqueue(now, 'urgent.backup', row.id, { caseId: row.id, person: row.person, wait })
    }
    flushOutbox(db, now)
    db.exec('COMMIT')
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}

// Rà lại mức nguy cơ của một nhóm nhỏ mỗi giây, vì mức còn đổi theo thời gian.
export function sweepRisk(db, now = Date.now()) {
  const engine = riskActions(db)
  const ids = engine.due(now)
  if (!ids.length) return 0
  db.exec('BEGIN IMMEDIATE')
  try {
    const changed = engine.assess(ids, now, 'rà soát định kỳ')
    flushOutbox(db, now)
    db.exec('COMMIT')
    return changed
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}

// Tìm cuộc gọi mất tín hiệu và thực hiện các lượt gọi lại đã đến hạn.
export function sweepCalls(db, now = Date.now()) {
  db.exec('BEGIN IMMEDIATE')
  try {
    callMonitor(db).sweep(now)
    flushOutbox(db, now)
    db.exec('COMMIT')
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}

// Việc chạy mỗi giây. Cảnh báo khẩn luôn chạy trước và không bị lỗi của các phần rà soát chặn lại.
export function tick(db) {
  escalate(db)
  for (const [name, sweep] of [
    ['cuộc gọi', sweepCalls],
    ['nguy cơ', sweepRisk],
  ])
    try {
      sweep(db)
    } catch (e) {
      console.error(`Rà soát ${name} chưa chạy được:`, e.message)
    }
}

export function flushOutbox(db, now = Date.now()) {
  const pending = db
    .prepare("SELECT * FROM outbox WHERE status='pending' ORDER BY id LIMIT 100")
    .all()
  if (!pending.length) return 0

  const roster = {
    ...DEFAULT_ROSTER,
    ...Object.fromEntries(
      db
        .prepare('SELECT key,value FROM clinical_config')
        .all()
        .map((x) => [x.key, x.value]),
    ),
  }
  const mark = db.prepare("UPDATE outbox SET status='dispatched',dispatchedAt=? WHERE id=?")
  const notify = db.prepare(
    'INSERT INTO notifications(at,channel,recipient,caseId,callId,consentChecked,message) VALUES(?,?,?,?,?,?,?)',
  )

  for (const job of pending) {
    let data = {}
    try {
      data = JSON.parse(job.payload || '{}')
    } catch {}
    if (job.topic === 'case.urgent') {
      notify.run(
        now,
        'On-Call SIP/Web',
        roster.primaryDoctor,
        job.refId,
        data.callId || null,
        1,
        `Cảnh báo khẩn CA-${String(job.refId).padStart(4, '0')}: ${data.issue || 'Nguy cơ cấp cứu'}`,
      )
      if (data.consentRelative) {
        notify.run(
          now,
          'SMS Người thân',
          data.relativeName || 'Người thân đã đăng ký',
          job.refId,
          data.callId || null,
          1,
          `Báo khẩn đã kiểm quyền đồng ý: Người thân cần hỗ trợ y tế, gọi 115 hoặc ${roster.hospitalHotline}.`,
        )
      }
    } else if (job.topic === 'urgent.backup') {
      notify.run(
        now,
        `Dự phòng ${data.wait || 45}s & Trạm Y tế`,
        `${roster.backupDoctor} · ${roster.healthStation}`,
        job.refId,
        null,
        1,
        `Quá ${data.wait || 45} giây chưa nhận CA-${String(job.refId).padStart(4, '0')}: chuyển tiếp người trực dự phòng và trạm y tế.`,
      )
    } else if (job.topic === 'risk.act') {
      notify.run(
        now,
        'Phân loại nguy cơ',
        roster.primaryDoctor,
        job.refId,
        null,
        1,
        `${caseCode(job.refId)} cần bác sĩ can thiệp: ${data.reason}.`,
      )
    } else if (['call.lost', 'call.mic', 'callback.failed'].includes(job.topic)) {
      const text = {
        'call.lost': `mất phản hồi, ${data.cause}. Chưa rõ nguyên nhân. Hệ thống đang gọi lại.`,
        'call.mic': `không nghe được người bệnh. ${data.mic}.`,
        'callback.failed': `đã tự gọi lại ${data.attempts} lần chưa được. Cần liên hệ trực tiếp.`,
      }[job.topic]
      notify.run(
        now,
        'Giám sát cuộc gọi',
        roster.primaryDoctor,
        job.refId,
        data.callId || null,
        1,
        `${caseCode(job.refId)}: ${text}`,
      )
    } else if (job.topic === 's1.sms_reminder') {
      notify.run(
        now,
        'SMS Voice Brandname',
        data.pseudoId || `NB-${String(data.person).padStart(4, '0')}`,
        null,
        job.refId,
        1,
        `[${roster.voiceBrandname}] Phòng khám gọi hỏi thăm bác chưa được, hệ thống sẽ gọi lại sau 60 phút.`,
      )
    } else if (job.topic === 's1.relative_non_urgent') {
      notify.run(
        now,
        'SMS Người thân (S1)',
        data.relativeName || 'Người thân đã đăng ký',
        null,
        job.refId,
        1,
        `Thông báo không khẩn: Phòng khám chưa liên lạc được với bác sau ${data.streak} lượt gọi định kỳ.`,
      )
    } else if (job.topic === 'device.alert') {
      notify.run(
        now,
        'Cổng thiết bị G2',
        roster.primaryDoctor,
        job.refId,
        null,
        1,
        `Cảnh báo từ thiết bị đo tại nhà (${data.source}): ${data.issue} · ${data.reading}.`,
      )
    } else if (job.topic === 'urgent.callback_2m') {
      notify.run(
        now,
        'Lịch gọi lại 2 phút (S4)',
        roster.primaryDoctor,
        job.refId,
        data.callId || null,
        1,
        `Có người bên cạnh đang gọi 115 cho CA-${String(job.refId).padStart(4, '0')}: đã nhường đường dây, người trực gọi lại sau 2 phút.`,
      )
    } else if (job.topic === 'urgent.dropped_45s') {
      notify.run(
        now,
        data.scenario === 'response_timeout' ? 'Chưa có phản hồi (S4)' : 'Rớt máy khẩn 45s (S4)',
        roster.primaryDoctor,
        job.refId,
        data.callId || null,
        1,
        data.scenario === 'response_timeout'
          ? 'Chưa có phản hồi trên màn hình. Kiểm tra liên lạc ngay, chưa xác định nguyên nhân.'
          : `Rớt máy khi đang khẩn CA-${String(job.refId).padStart(4, '0')}: yêu cầu người trực gọi lại trong 45 giây không chờ người bệnh gọi.`,
      )
    } else if (job.topic === 'urgent.alone_bridge') {
      notify.run(
        now,
        'Nối dây trực & 115 (S4)',
        `${roster.primaryDoctor} · ${roster.healthStation}`,
        job.refId,
        data.callId || null,
        1,
        `Người bệnh ở một mình CA-${String(job.refId).padStart(4, '0')}: giữ máy nối bác sĩ trực gọi 115 và báo trạm y tế gần nhất.`,
      )
    }
    mark.run(now, job.id)
  }
  return pending.length
}

function ensureColumns(db) {
  const cols = new Set(
    db
      .prepare('PRAGMA table_info(people)')
      .all()
      .map((c) => c.name),
  )
  const alters = [
    ['pseudoId', "TEXT DEFAULT ''"],
    ['condition', "TEXT DEFAULT 'Tăng huyết áp'"],
    ['protocol', "TEXT DEFAULT 'THA-v2.1'"],
    ['dispensed', 'INTEGER DEFAULT 30'],
    ['elapsedDays', 'INTEGER DEFAULT 20'],
    ['relativeName', "TEXT DEFAULT ''"],
    ['phone', "TEXT DEFAULT ''"],
    ['relPhone', "TEXT DEFAULT ''"],
    ['address', "TEXT DEFAULT ''"],
    ['region', "TEXT DEFAULT 'north'"],
    ['mode', "TEXT DEFAULT 'basic'"],
    ['followTier', "TEXT DEFAULT 'stable'"],
  ]
  for (const [name, def] of alters) {
    if (!cols.has(name)) db.exec(`ALTER TABLE people ADD COLUMN ${name} ${def}`)
  }

  const rCols = new Set(
    db
      .prepare('PRAGMA table_info(readings)')
      .all()
      .map((c) => c.name),
  )
  for (const [name, def] of [
    ['pulse', 'INTEGER DEFAULT 74'],
    ['weight', 'REAL DEFAULT 0'],
    ['source', "TEXT DEFAULT 'call'"],
  ]) {
    if (!rCols.has(name)) db.exec(`ALTER TABLE readings ADD COLUMN ${name} ${def}`)
  }
}

export function createStore(path = ':memory:', seed = true, clock = Date.now, connection = null) {
  const db = connection || connect(path)
  const audioDir = path === ':memory:' ? null : join(dirname(path), 'd3-audio')
  const audioVault = createAudioVault(audioDir)

  if (!connection)
    db.exec(`CREATE TABLE IF NOT EXISTS calls(
    id INTEGER PRIMARY KEY, person INTEGER NOT NULL, created INTEGER NOT NULL, phase TEXT NOT NULL,
    failures INTEGER DEFAULT 0, turns TEXT NOT NULL, parent INTEGER REFERENCES cases(id));
    CREATE TABLE IF NOT EXISTS cases(
    id INTEGER PRIMARY KEY, person INTEGER NOT NULL, callId INTEGER UNIQUE REFERENCES calls(id),
    issue TEXT, priority INTEGER, detail TEXT, quote TEXT, created INTEGER, deadline INTEGER,
    status TEXT DEFAULT 'new', taken INTEGER, closed INTEGER);
    CREATE TABLE IF NOT EXISTS events(
    id INTEGER PRIMARY KEY,caseId INTEGER REFERENCES cases(id),at INTEGER,action TEXT,note TEXT);
    -- Ca được báo khẩn lại có thể cần báo dự phòng thêm lần nữa.
    DROP INDEX IF EXISTS once_backup;
    -- Các cuộc gọi trước của một ca được báo lại, và vấn đề mà ca đang xử lý.
    CREATE TABLE IF NOT EXISTS case_calls(callId INTEGER PRIMARY KEY,caseId INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS case_problems(caseId INTEGER NOT NULL,problem TEXT NOT NULL,PRIMARY KEY(caseId,problem));

    -- Mức nguy cơ đang áp dụng, lịch sử thay đổi kèm hành động, và việc hệ thống đề xuất
    CREATE TABLE IF NOT EXISTS risk_state(
      person INTEGER PRIMARY KEY,level TEXT NOT NULL,rank INTEGER,since INTEGER NOT NULL,checked INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS risk_checked ON risk_state(checked);
    CREATE TABLE IF NOT EXISTS risk_log(
      id INTEGER PRIMARY KEY,person INTEGER NOT NULL,at INTEGER NOT NULL,before_level TEXT,
      after_level TEXT NOT NULL,action TEXT NOT NULL,caseId INTEGER,note TEXT,reason TEXT,source TEXT,version TEXT
    );
    CREATE INDEX IF NOT EXISTS risk_log_person ON risk_log(person,id DESC);
    CREATE TABLE IF NOT EXISTS risk_tasks(
      id INTEGER PRIMARY KEY,person INTEGER NOT NULL,kind TEXT NOT NULL,status TEXT NOT NULL,due INTEGER,
      reason TEXT,created INTEGER NOT NULL,decided INTEGER,actor TEXT
    );
    CREATE UNIQUE INDEX IF NOT EXISTS risk_task_once ON risk_tasks(person,kind) WHERE status IN ('open','proposed','accepted');

    -- Giám sát cuộc gọi trên web: tình trạng gần nhất, nhật ký và hàng đợi gọi lại
    CREATE TABLE IF NOT EXISTS call_watch(
      callId INTEGER PRIMARY KEY,person INTEGER NOT NULL,caseId INTEGER,status TEXT NOT NULL,mic TEXT NOT NULL,reason TEXT,
      words TEXT,started INTEGER NOT NULL,seen INTEGER NOT NULL,asked INTEGER,lost INTEGER
    );
    CREATE INDEX IF NOT EXISTS call_watch_live ON call_watch(status,seen);
    CREATE INDEX IF NOT EXISTS call_watch_case ON call_watch(caseId);
    CREATE TABLE IF NOT EXISTS call_log(
      id INTEGER PRIMARY KEY,callId INTEGER NOT NULL,person INTEGER NOT NULL,caseId INTEGER,at INTEGER NOT NULL,kind TEXT NOT NULL,note TEXT
    );
    CREATE INDEX IF NOT EXISTS call_log_call ON call_log(callId,id);
    CREATE TABLE IF NOT EXISTS callbacks(
      id INTEGER PRIMARY KEY,person INTEGER NOT NULL,callId INTEGER NOT NULL,caseId INTEGER,ring INTEGER,reason TEXT,urgent INTEGER NOT NULL,
      status TEXT NOT NULL,attempts INTEGER NOT NULL,due INTEGER NOT NULL,created INTEGER NOT NULL,updated INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS call_keys(key TEXT PRIMARY KEY,callId INTEGER NOT NULL,at INTEGER NOT NULL);
    CREATE UNIQUE INDEX IF NOT EXISTS callback_once ON callbacks(person) WHERE status IN ('queued','ringing');
    CREATE INDEX IF NOT EXISTS callback_case ON callbacks(caseId);

${MEDICINE_TABLES}
    -- Trí nhớ dài hạn của từng người bệnh, nhật ký nguồn của mỗi thay đổi, và tóm tắt sau cuộc gọi
    CREATE TABLE IF NOT EXISTS patient_memory(
      id INTEGER PRIMARY KEY,person INTEGER NOT NULL,kind TEXT NOT NULL,topic TEXT NOT NULL,text TEXT NOT NULL,status TEXT NOT NULL,
      quote TEXT,source TEXT NOT NULL,callId INTEGER,turn INTEGER,at INTEGER NOT NULL,updated INTEGER NOT NULL,actor TEXT,active INTEGER NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS memory_once ON patient_memory(person,topic) WHERE active=1;
    CREATE TABLE IF NOT EXISTS memory_log(
      id INTEGER PRIMARY KEY,memory INTEGER NOT NULL,person INTEGER NOT NULL,at INTEGER NOT NULL,action TEXT NOT NULL,
      status TEXT NOT NULL,text TEXT NOT NULL,quote TEXT,callId INTEGER,turn INTEGER,actor TEXT
    );
    CREATE INDEX IF NOT EXISTS memory_log_person ON memory_log(person,id DESC);
    CREATE INDEX IF NOT EXISTS memory_log_memory ON memory_log(memory,id DESC);
    CREATE INDEX IF NOT EXISTS memory_log_call ON memory_log(callId);
    CREATE TABLE IF NOT EXISTS call_summaries(
      callId INTEGER PRIMARY KEY,person INTEGER NOT NULL,at INTEGER NOT NULL,text TEXT NOT NULL,items TEXT NOT NULL,asked TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS call_summary_person ON call_summaries(person,callId DESC);

    -- Báo cáo tổng hợp cho bác sĩ: mỗi lần nội dung đổi là một bản, kèm mọi lần xác nhận và chỉnh sửa
    CREATE TABLE IF NOT EXISTS patient_reports(
      id INTEGER PRIMARY KEY,person INTEGER NOT NULL,at INTEGER NOT NULL,sign TEXT NOT NULL,mode TEXT NOT NULL,
      data TEXT NOT NULL,status TEXT NOT NULL,actor TEXT,reviewed INTEGER,note TEXT
    );
    CREATE INDEX IF NOT EXISTS patient_report_latest ON patient_reports(person,id DESC);
    CREATE INDEX IF NOT EXISTS patient_report_reviewed ON patient_reports(reviewed);
    CREATE TABLE IF NOT EXISTS report_log(
      id INTEGER PRIMARY KEY,report INTEGER NOT NULL,person INTEGER NOT NULL,at INTEGER NOT NULL,actor TEXT NOT NULL,
      action TEXT NOT NULL,item TEXT,old_text TEXT,new_text TEXT,note TEXT
    );
    CREATE INDEX IF NOT EXISTS report_log_person ON report_log(person,id DESC);
    CREATE TABLE IF NOT EXISTS daily_briefings(day INTEGER PRIMARY KEY,at INTEGER NOT NULL,data TEXT NOT NULL);

    -- Thời gian từng công đoạn của mỗi lượt nói, chỉ có mã cuộc gọi và mili giây
    CREATE TABLE IF NOT EXISTS turn_timing(
      callId INTEGER NOT NULL,turn INTEGER NOT NULL,at INTEGER NOT NULL,pause REAL,stt REAL,ai REAL,rag REAL,db REAL,tts REAL,total REAL,
      engine TEXT,cut REAL,bot REAL,PRIMARY KEY(callId,turn)
    );
    CREATE INDEX IF NOT EXISTS turn_timing_at ON turn_timing(at);

    -- Kết quả chấm khả năng nghe hiểu. Chỉ có mã câu, mã người đọc và chữ máy nghe được
    CREATE TABLE IF NOT EXISTS quality_runs(id TEXT PRIMARY KEY,at BIGINT NOT NULL,data TEXT NOT NULL);
    -- Phiên trải nghiệm thực địa. Chỉ có mã người tham gia, số đo và điểm chấm, không có tên hay lời nói
    CREATE TABLE IF NOT EXISTS field_trials(id TEXT PRIMARY KEY,code TEXT NOT NULL UNIQUE,at BIGINT NOT NULL,data TEXT NOT NULL);
    -- Đối chiếu bộ luật với mô hình. Chỉ có câu đã che thông tin cá nhân, không có mã người bệnh hay cuộc gọi
    CREATE TABLE IF NOT EXISTS model_checks(id TEXT PRIMARY KEY,at BIGINT NOT NULL,label TEXT,data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS agent_runs(id TEXT PRIMARY KEY,session TEXT NOT NULL,seq INTEGER NOT NULL,at BIGINT NOT NULL,data TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS agent_runs_at ON agent_runs(at);
    CREATE INDEX IF NOT EXISTS agent_runs_session ON agent_runs(session);

    -- R1 view table + full-text lookup
    CREATE TABLE IF NOT EXISTS people(
      id INTEGER PRIMARY KEY,name TEXT,year INTEGER,sex TEXT,med TEXT,daily INTEGER,days INTEGER,
      relative INTEGER,lookup TEXT,pseudoId TEXT DEFAULT '',condition TEXT DEFAULT 'Tăng huyết áp',
      protocol TEXT DEFAULT 'THA-v2.1',dispensed INTEGER DEFAULT 30,elapsedDays INTEGER DEFAULT 20,
      relativeName TEXT DEFAULT '',phone TEXT DEFAULT '',relPhone TEXT DEFAULT '',
      address TEXT DEFAULT '',region TEXT DEFAULT 'north',mode TEXT DEFAULT 'basic',
      followTier TEXT DEFAULT 'stable'
    );

    -- D1: Kho danh tính tách biệt (tên thật, SĐT, địa chỉ, người thân, đồng ý)
    CREATE TABLE IF NOT EXISTS d1_identity(
      id INTEGER PRIMARY KEY,pseudoId TEXT UNIQUE NOT NULL,name TEXT NOT NULL,
      phone TEXT,address TEXT,relative INTEGER,relativeName TEXT,relPhone TEXT,consentAudio INTEGER DEFAULT 1
    );

    -- D2: Kho sức khỏe ẩn danh (chỉ nối bằng pseudoId, không chứa tên/SĐT/địa chỉ)
    CREATE TABLE IF NOT EXISTS d2_clinical(
      pseudoId TEXT PRIMARY KEY,year INTEGER,sex TEXT,condition TEXT,protocol TEXT,
      med TEXT,daily INTEGER,days INTEGER,dispensed INTEGER,elapsedDays INTEGER,
      region TEXT,mode TEXT,followTier TEXT
    );

    -- D3 & C3: Siêu dữ liệu đoạn ghi âm mã hóa AES-256-GCM và kho khóa riêng mỗi đoạn
    CREATE TABLE IF NOT EXISTS d3_clips(
      clipId TEXT PRIMARY KEY,pseudoId TEXT NOT NULL,callId INTEGER,caseId INTEGER,
      turnIndex INTEGER,algorithm TEXT,sizeBytes INTEGER,encryptedBytes INTEGER,
      createdAt INTEGER,expiresAt INTEGER
    );
    CREATE TABLE IF NOT EXISTS d3_keys(
      clipId TEXT PRIMARY KEY,keyHex TEXT,ivHex TEXT,createdAt INTEGER,
      expiresAt INTEGER,destroyedAt INTEGER
    );

    -- N1 Outbox giao dịch & S6 Nhật ký thông báo
    CREATE TABLE IF NOT EXISTS outbox(
      id INTEGER PRIMARY KEY,at INTEGER NOT NULL,topic TEXT NOT NULL,refId INTEGER,
      payload TEXT,status TEXT DEFAULT 'pending',dispatchedAt INTEGER
    );
    CREATE INDEX IF NOT EXISTS outbox_pending ON outbox(status,id);

    CREATE TABLE IF NOT EXISTS notifications(
      id INTEGER PRIMARY KEY,at INTEGER NOT NULL,channel TEXT,recipient TEXT,
      caseId INTEGER,callId INTEGER,consentChecked INTEGER,message TEXT
    );

    -- G2 / R1 Nhật ký kiểm toán truy cập
    CREATE TABLE IF NOT EXISTS audit_log(
      id INTEGER PRIMARY KEY,at INTEGER NOT NULL,actor TEXT,role TEXT,scope TEXT,
      action TEXT,target TEXT,detail TEXT
    );

    -- Nhật ký tích hợp hệ sinh thái VNPT (SmartReader, VNPT HIS, vnCallbot, SmartVoice, GenAI)
    CREATE TABLE IF NOT EXISTS vnpt_logs(
      id INTEGER PRIMARY KEY,at INTEGER NOT NULL,service TEXT NOT NULL,action TEXT NOT NULL,
      refId TEXT,mode TEXT,detail TEXT
    );

    -- C4 / C5 Quản trị phác đồ lâm sàng và lịch trực
    CREATE TABLE IF NOT EXISTS clinical_protocols(
      code TEXT PRIMARY KEY,disease TEXT,version TEXT,approvedBy TEXT,updatedAt TEXT,
      safeSysMin INTEGER,safeSysMax INTEGER,alertSysMin INTEGER,alertSysMax INTEGER,
      urgentSysMin INTEGER,urgentSysMax INTEGER,cusumH INTEGER,questions TEXT
    );
    CREATE TABLE IF NOT EXISTS clinical_config(
      key TEXT PRIMARY KEY,value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS readings(
      id INTEGER PRIMARY KEY,person INTEGER NOT NULL,at INTEGER NOT NULL,
      sys INTEGER NOT NULL,dia INTEGER NOT NULL,callId INTEGER,
      pulse INTEGER DEFAULT 74,weight REAL DEFAULT 0,source TEXT DEFAULT 'call'
    );
    CREATE TABLE IF NOT EXISTS wellness(
      person BIGINT NOT NULL REFERENCES people(id), metric TEXT NOT NULL, day BIGINT NOT NULL,
      amount DOUBLE PRECISION NOT NULL, origin TEXT NOT NULL, entered BIGINT NOT NULL,
      PRIMARY KEY(person,metric,day)
    );
    CREATE INDEX IF NOT EXISTS wellness_by_day ON wellness(person,day);
    CREATE TABLE IF NOT EXISTS wellness_reset(person BIGINT PRIMARY KEY,changed BIGINT NOT NULL);
    CREATE TABLE IF NOT EXISTS baseline_resets(person INTEGER PRIMARY KEY,after_id INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS readings_person ON readings(person,at,id);
    CREATE INDEX IF NOT EXISTS people_lookup ON people(lookup);
    CREATE INDEX IF NOT EXISTS queue_open ON cases(priority,created DESC,id DESC) WHERE status!='closed';
    CREATE INDEX IF NOT EXISTS queue_status ON cases(status,priority,created DESC,id DESC);
    CREATE INDEX IF NOT EXISTS cases_person ON cases(person,id DESC);
    CREATE INDEX IF NOT EXISTS cases_closed ON cases(closed DESC,id DESC);
    CREATE INDEX IF NOT EXISTS cases_created ON cases(created);
    CREATE INDEX IF NOT EXISTS cases_taken ON cases(taken);
    CREATE INDEX IF NOT EXISTS calls_created ON calls(created);
    CREATE INDEX IF NOT EXISTS calls_person ON calls(person,id DESC);
    CREATE INDEX IF NOT EXISTS schedule_active ON calls(person,id DESC)
      WHERE phase IN ('verify','ask','clarify','follow','count','callback');
    CREATE INDEX IF NOT EXISTS last_answer ON calls(person,id DESC) WHERE phase NOT IN ('missed','verify','ended');
    CREATE INDEX IF NOT EXISTS missed_index ON calls(person,id DESC) WHERE phase='missed';
    CREATE INDEX IF NOT EXISTS clip_case ON d3_clips(caseId);
    CREATE INDEX IF NOT EXISTS callback_latest ON calls(parent,id DESC);
    CREATE INDEX IF NOT EXISTS callback_index ON calls(parent,phase);
    CREATE INDEX IF NOT EXISTS event_log ON events(caseId,id DESC);
    CREATE TABLE IF NOT EXISTS changes(id INTEGER PRIMARY KEY,v INTEGER NOT NULL);
    INSERT OR IGNORE INTO changes VALUES(1,0);
    -- Nhật ký kiểm toán chỉ thêm, chưa quá hạn lưu một năm thì không xóa được. Ai làm gì, lúc nào thì
    -- không sửa được. Riêng phần mô tả được xóa trắng khi người bệnh yêu cầu xóa dữ liệu
    CREATE TRIGGER IF NOT EXISTS audit_fixed BEFORE UPDATE ON audit_log
      WHEN NEW.detail!='[đã xóa]' OR NEW.at!=OLD.at OR NEW.actor IS NOT OLD.actor OR NEW.role IS NOT OLD.role
        OR NEW.scope IS NOT OLD.scope OR NEW.action IS NOT OLD.action OR NEW.target IS NOT OLD.target BEGIN SELECT RAISE(ABORT,'audit_log chỉ được thêm'); END;
    CREATE TRIGGER IF NOT EXISTS audit_kept BEFORE DELETE ON audit_log
      WHEN OLD.at>(SELECT max(at) FROM audit_log)-31536000000 BEGIN SELECT RAISE(ABORT,'audit_log chưa hết hạn lưu'); END;
    CREATE TRIGGER IF NOT EXISTS new_call AFTER INSERT ON calls BEGIN UPDATE changes SET v=v+1 WHERE id=1; END;
    CREATE TRIGGER IF NOT EXISTS change_call AFTER UPDATE ON calls BEGIN UPDATE changes SET v=v+1 WHERE id=1; END;
    CREATE TRIGGER IF NOT EXISTS new_event AFTER INSERT ON events BEGIN UPDATE changes SET v=v+1 WHERE id=1; END;
    CREATE TRIGGER IF NOT EXISTS wellness_add AFTER INSERT ON wellness BEGIN UPDATE changes SET v=v+1 WHERE id=1; END;
    CREATE TRIGGER IF NOT EXISTS wellness_edit AFTER UPDATE ON wellness BEGIN UPDATE changes SET v=v+1 WHERE id=1; END;
    CREATE TRIGGER IF NOT EXISTS new_reading AFTER INSERT ON readings BEGIN UPDATE changes SET v=v+1 WHERE id=1; END;
    CREATE TRIGGER IF NOT EXISTS change_key AFTER UPDATE ON d3_keys BEGIN UPDATE changes SET v=v+1 WHERE id=1; END;
    CREATE TRIGGER IF NOT EXISTS change_proto AFTER UPDATE ON clinical_protocols BEGIN UPDATE changes SET v=v+1 WHERE id=1; END;
    CREATE TRIGGER IF NOT EXISTS change_cfg AFTER INSERT ON clinical_config BEGIN UPDATE changes SET v=v+1 WHERE id=1; END;
    CREATE TRIGGER IF NOT EXISTS new_risk_log AFTER INSERT ON risk_log BEGIN UPDATE changes SET v=v+1 WHERE id=1; END;
    CREATE TRIGGER IF NOT EXISTS risk_task_edit AFTER UPDATE ON risk_tasks BEGIN UPDATE changes SET v=v+1 WHERE id=1; END;
    CREATE TRIGGER IF NOT EXISTS new_call_log AFTER INSERT ON call_log BEGIN UPDATE changes SET v=v+1 WHERE id=1; END;
    CREATE TRIGGER IF NOT EXISTS callback_add AFTER INSERT ON callbacks BEGIN UPDATE changes SET v=v+1 WHERE id=1; END;
    CREATE TRIGGER IF NOT EXISTS callback_edit AFTER UPDATE ON callbacks BEGIN UPDATE changes SET v=v+1 WHERE id=1; END;
    CREATE TRIGGER IF NOT EXISTS medication_check_edit AFTER INSERT ON medication_check_log BEGIN UPDATE changes SET v=v+1 WHERE id=1; END;
    CREATE TRIGGER IF NOT EXISTS memory_add AFTER INSERT ON memory_log BEGIN UPDATE changes SET v=v+1 WHERE id=1; END;
    CREATE TRIGGER IF NOT EXISTS report_add AFTER INSERT ON patient_reports BEGIN UPDATE changes SET v=v+1 WHERE id=1; END;
    CREATE TRIGGER IF NOT EXISTS report_edit AFTER UPDATE ON patient_reports BEGIN UPDATE changes SET v=v+1 WHERE id=1; END;
    CREATE TRIGGER IF NOT EXISTS new_vnpt_log AFTER INSERT ON vnpt_logs BEGIN UPDATE changes SET v=v+1 WHERE id=1; END;
    `)
  if (!connection) {
    ensureColumns(db)
    if (
      !db
        .prepare('PRAGMA table_info(d3_clips)')
        .all()
        .some((c) => c.name === 'origin')
    )
      db.exec("ALTER TABLE d3_clips ADD COLUMN origin TEXT DEFAULT 'demo'")
  }

  if (
    !connection &&
    !db
      .prepare('PRAGMA table_info(turn_timing)')
      .all()
      .some((c) => c.name === 'cut')
  )
    db.exec('ALTER TABLE turn_timing ADD COLUMN cut REAL')
  if (
    !connection &&
    !db
      .prepare('PRAGMA table_info(turn_timing)')
      .all()
      .some((c) => c.name === 'bot')
  )
    db.exec('ALTER TABLE turn_timing ADD COLUMN bot REAL')

  const rosterToLoad = PROFILES_60
  const upsertPerson = db.prepare(
    `INSERT INTO people(
      id,name,year,sex,med,daily,days,relative,lookup,pseudoId,condition,protocol,
      dispensed,elapsedDays,relativeName,phone,relPhone,address,region,mode,followTier
    ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET pseudoId=excluded.pseudoId WHERE people.pseudoId IS NULL OR people.pseudoId=''`,
  )
  const upsertD1 = db.prepare(
    `INSERT INTO d1_identity(id,pseudoId,name,phone,address,relative,relativeName,relPhone,consentAudio)
     VALUES(?,?,?,?,?,?,?,?,?)
     ON CONFLICT(id) DO NOTHING`,
  )
  const upsertD2 = db.prepare(
    `INSERT INTO d2_clinical(pseudoId,year,sex,condition,protocol,med,daily,days,dispensed,elapsedDays,region,mode,followTier)
     VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)
     ON CONFLICT(pseudoId) DO NOTHING`,
  )
  function insertPerson(p) {
    upsertPerson.run(
      p.id,
      p.name,
      p.year,
      p.sex,
      p.med,
      p.daily,
      p.days,
      Number(p.relative),
      normalize(p.name) + ' nb-' + String(p.id).padStart(4, '0') + ' ' + p.pseudoId.toLowerCase(),
      p.pseudoId,
      p.condition,
      p.protocol,
      p.dispensed,
      p.elapsedDays,
      p.relativeName,
      p.phone,
      p.relPhone,
      p.address,
      p.region,
      p.mode,
      p.followTier,
    )
    upsertD1.run(
      p.id,
      p.pseudoId,
      p.name,
      p.phone,
      p.address,
      Number(p.relative),
      p.relativeName,
      p.relPhone,
      p.consentAudio === false ? 0 : 1,
    )
    upsertD2.run(
      p.pseudoId,
      p.year,
      p.sex,
      p.condition,
      p.protocol,
      p.med,
      p.daily,
      p.days,
      p.dispensed,
      p.elapsedDays,
      p.region,
      p.mode,
      p.followTier,
    )
  }
  db.exec('BEGIN IMMEDIATE')
  try {
    for (const p of rosterToLoad) {
      insertPerson(p)
    }

    const insProto = db.prepare(
      `INSERT OR IGNORE INTO clinical_protocols(
        code,disease,version,approvedBy,updatedAt,safeSysMin,safeSysMax,
        alertSysMin,alertSysMax,urgentSysMin,urgentSysMax,cusumH,questions
      ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    )
    for (const pr of DEFAULT_PROTOCOLS) {
      insProto.run(
        pr.code,
        pr.disease,
        pr.version,
        pr.approvedBy,
        pr.updatedAt,
        pr.safeSys[0],
        pr.safeSys[1],
        pr.alertSys[0],
        pr.alertSys[1],
        pr.urgentSys[0],
        pr.urgentSys[1],
        pr.cusumH,
        JSON.stringify(pr.questions),
      )
    }
    const insCfg = db.prepare('INSERT OR IGNORE INTO clinical_config(key,value) VALUES(?,?)')
    for (const [k, v] of Object.entries(DEFAULT_ROSTER)) insCfg.run(k, String(v))
    db.exec('COMMIT')
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }

  const profile = (id) => db.prepare('SELECT * FROM people WHERE id=?').get(id)
  const run = (sql, ...args) => db.prepare(sql).run(...args).lastInsertRowid
  const one = (sql, ...args) => db.prepare(sql).get(...args)
  const all = (sql, ...args) => db.prepare(sql).all(...args)
  const tx = (fn) => {
    db.exec('BEGIN IMMEDIATE')
    try {
      const result = fn()
      db.exec('COMMIT')
      return result
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }

  const audit = (at, actor, role, scope, action, target, detail) =>
    run(
      'INSERT INTO audit_log(at,actor,role,scope,action,target,detail) VALUES(?,?,?,?,?,?,?)',
      at,
      actor,
      role,
      scope,
      action,
      target,
      detail,
    )

  const cases = caseWriter(db)
  const medicines = medicineStore(db)
  const enqueueOutbox = cases.enqueue
  const risks = riskActions(db)
  const monitor = callMonitor(db)
  const memory = memoryKeeper(db)
  // Vết các Agent chạy trong giao dịch. Luồng cơ sở dữ liệu lấy ra sau mỗi yêu cầu.
  const trace = createTrace()
  // Tính lại mức nguy cơ ngay trong giao dịch vừa ghi. Lỗi ở đây chỉ hủy phần tính lại,
  // không được làm mất cuộc gọi hay ca khẩn vừa mở, và lượt rà soát sau sẽ làm bù.
  function settle(person, now, source) {
    const ids = [].concat(person)
    trace.run(risk, () =>
      guarded('tính lại mức nguy cơ', () => {
        risks.assess(ids, now, source)
        flushOutbox(db, now)
        return one('SELECT level FROM risk_state WHERE person=?', ids[0])?.level
      }),
    )
  }
  function guarded(what, work) {
    db.exec('SAVEPOINT extra')
    try {
      const out = work()
      db.exec('RELEASE SAVEPOINT extra')
      return out
    } catch (e) {
      db.exec('ROLLBACK TO SAVEPOINT extra')
      db.exec('RELEASE SAVEPOINT extra')
      console.error(`Chưa ${what} được:`, e.message)
      trace.failed()
      return null
    }
  }

  function sealTurnClip(personRow, callId, caseId, turnIndex, quoteText, now, wavBuf = null) {
    const clipId = `clip-${callId}-${turnIndex}`
    if (one('SELECT 1 FROM d3_clips WHERE clipId=?', clipId)) return clipId
    if (!one('SELECT consentAudio FROM d1_identity WHERE id=?', personRow.id)?.consentAudio)
      return null
    const buf = wavBuf ? Buffer.from(wavBuf) : synthesizeDemoWav(quoteText, 900)
    const meta = audioVault.seal(clipId, buf, now)
    const pseudoId = personRow?.pseudoId || `PS-${String(personRow?.id || 0).padStart(6, '0')}`
    run(
      `INSERT INTO d3_clips(clipId,pseudoId,callId,caseId,turnIndex,algorithm,sizeBytes,encryptedBytes,createdAt,expiresAt,origin)
       VALUES(?,?,?,?,?,?,?,?,?,?,?)`,
      meta.clipId,
      pseudoId,
      callId,
      caseId,
      turnIndex,
      meta.algorithm,
      meta.sizeBytes,
      meta.encryptedBytes,
      meta.createdAt,
      meta.expiresAt,
      wavBuf ? 'microphone' : 'demo',
    )
    run(
      `INSERT INTO d3_keys(clipId,keyHex,ivHex,createdAt,expiresAt,destroyedAt)
       VALUES(?,?,?,?,?,NULL)`,
      meta.clipId,
      meta.keyHex,
      meta.ivHex,
      meta.createdAt,
      meta.expiresAt,
    )
    return clipId
  }

  const getCase = (id) => one('SELECT * FROM cases WHERE id=?', id)
  function getCall(id) {
    const c = one('SELECT * FROM calls WHERE id=?', id)
    expect(c, 'Không tìm thấy cuộc gọi.', 404)
    return { ...c, turns: JSON.parse(c.turns) }
  }
  const event = cases.event
  // Ca của một cuộc gọi, kể cả cuộc gọi cũ của ca đã được báo lại.
  const caseOfCall = (callId) =>
    one('SELECT * FROM cases WHERE callId=?', callId) ||
    one('SELECT c.* FROM case_calls l JOIN cases c ON c.id=l.caseId WHERE l.callId=?', callId)
  const insertCall = (person, at, phase, turns, parent = null) =>
    run(
      'INSERT INTO calls(person,created,phase,turns,parent) VALUES(?,?,?,?,?)',
      person,
      at,
      phase,
      JSON.stringify(turns),
      parent,
    )

  function open(person, callId, now, issue, quote, priority, detail = '', recordClip = false) {
    const id = cases.open({ person, callId, now, issue, quote, priority, detail })
    if (recordClip) sealTurnClip(profile(person), callId, id, 2, quote, now)
    return id
  }

  const demoDoctor = { sub: 'Bác sĩ trực', role: 'doctor' }
  const demoAdmin = { sub: 'Quản trị viên', role: 'admin' }
  function take(id, now, actor = demoDoctor) {
    expect(getCase(id)?.status === 'new', 'Ca này đã được nhận hoặc không tồn tại.', 409)
    const claimed = db
      .prepare("UPDATE cases SET status='taken',taken=? WHERE id=? AND status='new'")
      .run(now, id)
    expect(claimed.changes === 1, 'Ca đã được tiếp nhận.', 409)
    event(id, now, 'take', actor.sub + ' tiếp nhận')
    audit(now, actor.sub, actor.role, 'cases:write', 'take_case', `CA-${id}`, 'Tiếp nhận xử lý ca')
  }

  function close(id, now, action, note, actor = demoDoctor) {
    expect(getCase(id)?.status === 'taken', 'Ca chưa được nhận hoặc đã đóng.', 409)
    run("UPDATE cases SET status='closed',closed=? WHERE id=?", now, id)
    event(id, now, action, note)
    monitor.caseClosed(id, now)
    run(
      "UPDATE calls SET phase='ended' WHERE parent=? AND phase IN ('verify','callback','clarify')",
      id,
    )
    // Lý do đóng ca là chữ gõ tự do, có thể có tên người bệnh, nên chỉ nằm trong nhật ký ca.
    audit(
      now,
      actor.sub,
      actor.role,
      'cases:write',
      'close_case',
      `CA-${id}`,
      'Đã đóng ca, lý do ghi trong nhật ký ca',
    )
  }

  if (seed)
    tx(() => {
      const now = clock()
      if (!one('SELECT count(*) n FROM readings').n) {
        const addReading = db.prepare(
          'INSERT INTO readings(person,at,sys,dia,pulse,source) VALUES(?,?,?,?,?,?)',
        )
        const jitter = [-3, 2, -1, 4, -2, 1, 3, -4, 0, 2, -2, 3, -1, 2, -3, 1, 4, -2, 0, 3, -1]
        for (const p of PROFILES_60) {
          const baseSys = 122 + (p.id % 5) * 2
          const baseDia = 75 + (p.id % 4)
          const src = p.mode === 'extended' ? 'bp_monitor' : 'call'
          for (let k = 0; k < 21; k++) {
            addReading.run(
              p.id,
              now - (28 - k) * dayMs,
              baseSys + jitter[(k + p.id) % jitter.length],
              baseDia + Math.round(jitter[(k + p.id) % jitter.length] / 2),
              71 + ((k + p.id) % 8),
              src,
            )
          }
          const tail =
            p.id === 2 || p.id === 16 || p.id === 32
              ? [136, 138, 140, 141, 143, 144, 146]
              : p.id === 1
                ? [129, 131, 133, 134, 136]
                : [baseSys + 1, baseSys - 2, baseSys + 2, baseSys]
          tail.forEach((sys, idx) => {
            addReading.run(
              p.id,
              now - (tail.length - idx) * dayMs,
              sys,
              baseDia + Math.round((sys - baseSys) * 0.45),
              73 + (idx % 6),
              src,
            )
          })
        }
      }
      if (one('SELECT count(*) n FROM calls').n) {
        return
      }
      // Dữ liệu diễn thử trong 7 khoảng 24 giờ gần nhất (giữ nguyên 92 cuộc gọi lịch sử trên 12 hồ sơ đầu).
      const sample = (person, at, row, withClip = false) => {
        const [issue, quote, priority] = row
        const callId = insertCall(person, at, 'case', [
          msg('bot', question),
          msg('user', quote),
          msg('bot', 'Cháu đã ghi nhận để bác sĩ kiểm tra.'),
        ])
        return open(
          person,
          callId,
          at,
          issue,
          quote,
          priority,
          issue === 'Sắp hết thuốc'
            ? '2 viên Amlodipin đủ khoảng 2 ngày theo đơn mẫu. Còn 7 ngày đến lịch hẹn.'
            : '',
          withClip,
        )
      }
      for (let day = 6; day >= 0; day--) {
        const total = [17, 12, 15, 8, 13, 9, 10][day]
        for (let j = 0; j < total; j++) {
          const at = now - (day * 1440 + 45 + j * 70) * minute,
            person = ((day + j) % 12) + 1
          if (j < [5, 4, 6, 3, 5, 2, 3][day]) {
            const id = sample(person, at, samples[1 + ((j + day) % 7)], false)
            const lag = day === 0 ? 3 : [95, 215, 60, 190, 410][(day + j) % 5]
            const taken = at + lag * minute
            take(id, taken)
            close(
              id,
              taken + (day === 0 ? 20 : 110 + ((day * j) % 4) * 155) * minute,
              'manual',
              'Đã liên hệ và ghi nhận kết quả trong buổi diễn thử.',
            )
          } else
            insertCall(person, at, 'done', [
              msg('bot', question),
              msg('user', 'Bác vẫn khỏe.'),
              msg('bot', 'Cảm ơn bác ạ.'),
            ])
        }
      }
      for (let i = samples.length - 1; i >= 0; i--) {
        const at = now - [0.2, 6, 11, 18, 24, 35, 42, 58][i] * minute
        const id = sample(i + 1, at, samples[i], true)
        if ([3, 4, 7].includes(i)) take(id, at + minute)
      }
      flushOutbox(db, now)
      settle(
        PROFILES_60.map((p) => p.id),
        now,
        'ghi nhận lần đầu',
      )
    })

  function resetIfChanged(previous, updated) {
    if (
      normalize(previous.med || '') === normalize(updated.med) &&
      previous.daily === updated.daily
    )
      return
    run(
      'INSERT INTO wellness_reset(person,changed) VALUES(?,?) ON CONFLICT(person) DO UPDATE SET changed=excluded.changed',
      previous.id,
      clock(),
    )
    const last = one('SELECT COALESCE(max(id),0) last FROM readings WHERE person=?', previous.id)
    run(
      'INSERT INTO baseline_resets(person,after_id) VALUES(?,?) ON CONFLICT(person) DO UPDATE SET after_id=excluded.after_id',
      previous.id,
      last.last,
    )
  }
  function protocolLimits(protocolCode) {
    const row = one('SELECT * FROM clinical_protocols WHERE code=?', protocolCode || 'THA-v2.1')
    if (!row) return {}
    return {
      cusumH: row.cusumH,
      safeSys: [row.safeSysMin, row.safeSysMax],
      alertSys: [row.alertSysMin, row.alertSysMax],
      urgentSys: [row.urgentSysMin, row.urgentSysMax],
    }
  }

  function start(person, parent = null, missedId = null, advice = false, ring = false) {
    return tx(() => {
      if (missedId != null) {
        const prior = getCall(missedId)
        const latest = one('SELECT id FROM calls WHERE person=? ORDER BY id DESC LIMIT 1', person)
        expect(
          prior.person === person &&
            prior.phase === 'missed' &&
            latest?.id === missedId &&
            parent === null,
          'Cuộc gọi nhỡ đã thay đổi. Vui lòng tải lại.',
          409,
        )
        parent = prior.parent && getCase(prior.parent)?.status === 'taken' ? prior.parent : null
      }
      if (parent !== null) {
        const c = getCase(parent)
        expect(c?.status === 'taken', 'Hãy tiếp nhận ca trước khi gọi lại.', 409)
        person = c.person
        const prev = one(
          "SELECT id FROM calls WHERE parent=? AND phase IN ('verify','callback','clarify')",
          parent,
        )
        if (prev) return getCall(prev.id)
      }
      const p = profile(person)
      expect(Number.isInteger(person) && !!p && p.mode !== 'erased')
      monitor.makeWay(person, clock())
      const ongoing = one(
        "SELECT id FROM calls WHERE person=? AND phase IN ('verify','ask','clarify','follow','count','callback') ORDER BY id DESC LIMIT 1",
        person,
      )
      expect(!ongoing, 'Hồ sơ đang có cuộc gọi. Mở cuộc gọi đang diễn ra để tiếp tục.', 409)
      const now = clock()
      const intro = missedId
        ? 'Cảm ơn bác đã gọi lại CareLoop. Bác cho cháu xin năm sinh để xác minh lại nhé.'
        : advice
          ? 'Cháu là trợ lý AI CareLoop. Trước khi trao đổi, bác cho cháu xin năm sinh nhé.'
          : greeting
      const id = insertCall(
        person,
        now,
        'verify',
        [
          {
            ...msg('bot', intro),
            ...(missedId ? { missedId } : {}),
            ...(advice ? { advice: true } : {}),
            ...(ring ? { ring: true } : {}),
          },
        ],
        parent,
      )
      if (parent) event(parent, now, 'call', 'Bắt đầu gọi lại xác nhận #' + id)
      audit(
        now,
        'R1 Session Loader',
        'call_agent',
        'call:session',
        'issue_ram_package',
        p.pseudoId || `NB-${person}`,
        `Cấp gói phiên tối thiểu cho cuộc gọi #${id}`,
      )
      return getCall(id)
    })
  }

  // “Còn đủ”, “còn nhiều lắm”: lời đáp ngắn, không kèm triệu chứng.
  const plainSupply = (text) => text.split(/\s+/).length <= 6 && !symptomsIn(text).length

  // Lượt này đã được nhận trước đó chưa. Câu ghép với phần nói dở thì phần gửi lại nằm ở cuối câu.
  function sentTurn(id, version, text) {
    const c = getCall(id)
    const sent = c.turns[version]
    if (c.turns.length !== version + 2 || sent?.by !== 'user' || typeof text !== 'string')
      return null
    const same = sent.text.startsWith('[Đã ẩn')
      ? c.phase !== 'verify'
      : sent.text.endsWith(text.trim())
    if (!same || !text.trim()) return null
    const found = caseOfCall(id)
    return { ...c, caseId: found?.id, priority: found?.priority }
  }

  function respond(id, text, version, signal = null, decision = null, wav = null, heard = {}) {
    return tx(() => {
      const c = getCall(id)
      expect(
        active.includes(c.phase) && c.turns.length === version,
        'Cuộc gọi đã thay đổi. Mở lại từ lịch sử gọi.',
        409,
      )
      expect(typeof text === 'string' && text.trim() && text.length <= 500)
      text = text.trim()
      const now = clock(),
        p = profile(c.person)
      const asked = { ...c, turns: [...c.turns] }

      let readingStatus = null
      if (c.phase !== 'verify') {
        const bp = parseBloodPressure(text)
        if (bp && bp.dia !== null) {
          run(
            "INSERT INTO readings(person,at,sys,dia,callId,source) VALUES(?,?,?,?,?,'call')",
            c.person,
            now,
            bp.sys,
            bp.dia,
            id,
          )
          const series = all(
            'SELECT at,sys,dia FROM readings r WHERE person=? AND id>COALESCE((SELECT after_id FROM baseline_resets WHERE person=r.person),0) ORDER BY at,id',
            c.person,
          )
          readingStatus = analyzeReadings(series, protocolLimits(p.protocol))
        }
      }

      const medicineCallback = c.parent && getCase(c.parent)?.issue === 'Sắp hết thuốc'
      // Lời đáp ngắn được đổi sang câu chuẩn để xử lý, còn nguyên văn vẫn được lưu lại.
      const answer =
        c.phase === 'verify' ||
        signal ||
        urgentIntent(decision?.intent) ||
        ((c.turns.at(-1).calm || c.turns.at(-1).probe) && settles(text))
          ? null
          : confirmed(c, text) || readAnswer(text) || botAnswer(c, decision, text)
      // Luật đọc câu đã chuẩn hóa. Lời gốc và bản chuẩn hóa đều được lưu để đối chiếu.
      const clean = c.phase === 'verify' ? null : normalizeSpeech(text)
      const said = plainAnswer(c, answer, clean ? clean.text : dialect(text))
      const aside = sideReply(c, answer, { ...heard, text })
      const rules = () => step(c, p, said, signal, readingStatus, medicineCallback)
      const base =
        aside ||
        (c.phase === 'count'
          ? trace.run({ ...medication, recover: null }, null, { work: rules, report: counted })
          : rules())
      const consult = (call, text) => trace.run(knowledge, { call, text })
      let next = aside || dialogueBranch(c, p, said, base, decision, consult)
      const plan = c.turns.at(-1).plan
      if (aside) {
        // Giữ nguyên câu hỏi đang dở.
      } else if (plan && c.phase !== 'verify')
        next =
          trace.run(
            context,
            () =>
              guarded('hỏi tiếp theo trí nhớ', () =>
                memory.follow({
                  state: { ...pendingPlan(c, plan), at: now },
                  next,
                  text: said,
                  person: p,
                  signal,
                  unsure: answer?.intent === 'unsure',
                  better: answer?.intent === 'better',
                }),
              ),
            { report: followed },
          ) || next
      // “Thuốc còn đủ không?” – “Không” là thiếu thuốc, không phải mọi việc đều ổn.
      else if (
        c.turns.at(-1).protocol &&
        (next.phase === 'done' ||
          (next.issue === 'Cần kiểm tra lời kể' && (answer || plainSupply(text))))
      ) {
        const recall = c.turns.at(-1).asked || c.turns.at(-1).text
        const supply = interpret({ kind: 'protocol', topic: 'supply', recall }, said)
        if (supply && !supply.missed && next.phase === 'case')
          next = {
            phase: 'ask',
            reply: 'Dạ, cháu ghi nhận là thuốc còn đủ. Hôm nay bác thấy trong người thế nào ạ?',
            heard: supply,
          }
        if (supply?.missed)
          next = {
            phase: 'count',
            reply: 'Bác đếm lại và đọc giúp cháu tên trên vỉ cùng số viên còn lại nhé.',
          }
      }
      // Đã nhận ra triệu chứng hay việc cụ thể thì báo bác sĩ luôn, không hỏi lại.
      if (!factsIn(text, p).length && !symptomsIn(text).length)
        next = askAgain(c, next, speechIssues(text)) || next
      // A12 chạy sau luật khẩn. Có dấu hiệu nguy hiểm thì bỏ qua, việc hỏi tên thuốc không được chen vào.
      const naming = c.turns.at(-1).drug
      const calm =
        c.phase !== 'verify' &&
        !signal &&
        !urgentIntent(decision?.intent) &&
        contextOf(text).risk !== 'urgent' &&
        contextOf(said).risk !== 'urgent' &&
        !(next.phase === 'case' && next.priority === 0) &&
        !next.probe
      const prior = guarded('đọc lượt thuốc trước', () => medicines.prior(id, c.turns.length - 1))
      // Đang hỏi xác nhận “Ý bác là có” thì vẫn đối chiếu tên thuốc vừa nói. Thuốc khác đơn được chuyển
      // người kiểm tra, câu hỏi xác nhận giữ nguyên.
      const holding =
        aside && (naming ? ['repeat', 'pause', 'redo'].includes(answer.intent) : !aside.check)
      const drug =
        calm && !holding
          ? trace.run(verification, {
              text,
              med: p.med,
              pending: naming,
              next,
              hint: decision?.medicineTalk,
              prior,
            })
          : null
      if (holding && naming && next.phase === c.phase) next.drug = naming
      if (drug?.next) next = drug.next
      // Không đọc được cách xưng hô đã chọn thì dùng cách mặc định, không được làm hỏng lượt khẩn.
      const chosen = guarded('đọc cách xưng hô', () => memory.addressChoice(p.id))
      const address = addressOf(p, now, chosen || '')
      if (c.phase === 'verify' && next.phase === 'ask' && c.turns[0].advice) {
        next.reply =
          'Bác muốn hỏi điều gì về sức khỏe ạ? Cháu có thể giúp bác theo dõi triệu chứng và chuẩn bị đi khám.'
        next.topic = 'advice'
      } else if (c.phase === 'verify' && next.phase === 'ask') {
        const profileOf = { medicine: trace.run(medication, p), limits: protocolLimits(p.protocol) }
        const agenda = trace.run(
          context,
          () => guarded('đọc trí nhớ', () => memory.plan(p, c, now, profileOf)),
          { report: planned },
        )
        const name = p.name.trim().split(/\s+/).at(-1)
        if (agenda) {
          // Đã từng trò chuyện: hỏi tiếp chuyện lần trước rồi mới tới câu theo bệnh nền.
          Object.assign(next, memory.ask(agenda))
          next.reply = `Cảm ơn bác ${name}. ${next.reply}`
          next.name = name
        } else {
          const item = memory.protocolItem(p, c, now, profileOf)
          if (item) {
            next.reply = 'Cảm ơn bác. ' + item.say
            next.protocol = item.protocol
          }
        }
      }
      if (next.phase === 'case' && c.phase === 'follow') {
        const history = contextDetail(c)
        if (history && !next.detail?.includes(history))
          next.detail = [history, next.detail].filter(Boolean).join(' · ')
      }
      if (decision?.note && next.phase === 'case' && !next.detail?.includes('A5:')) {
        next.detail = (next.detail ? next.detail + ' · ' : '') + decision.note
      }
      if (c.turns.length >= 39 && active.includes(next.phase))
        Object.assign(next, {
          phase: 'case',
          priority: 1,
          issue: 'Cần người trực tiếp tục',
          reply: 'Cháu đã chuyển lời để nhân viên hỗ trợ bác ạ.',
        })
      // Một câu có nhiều vấn đề thì ca phải ghi đủ, không chỉ vấn đề nhận ra đầu tiên.
      if (next.phase === 'case' && ['Quên uống thuốc', 'Chóng mặt'].includes(next.issue)) {
        const told = factsIn(text, p).filter((f) => f.status === 'open' && f.kind !== 'appointment')
        const names = [...new Set([...told.map((f) => f.text), next.issue])]
        if (names.length > 1) {
          next.issue = names.map((x, i) => (i ? x[0].toLowerCase() + x.slice(1) : x)).join(', ')
          next.reply = 'Dạ, cháu đã ghi nhận tình trạng của bác để bác sĩ theo dõi ạ.'
        }
      }
      if (c.phase !== 'verify' || ['ask', 'callback'].includes(next.phase))
        next.reply = speakTo(next.reply, address)
      const verifying = c.phase === 'verify' && next.phase !== 'case'
      // Cách hiểu dùng chung của lượt này. Các Agent sau đọc lại, không tự suy diễn lần nữa.
      const seen = verifying ? {} : contextOf(text)
      // Khung đầy đủ của lượt nói, lưu riêng với lời gốc để bác sĩ đối chiếu.
      const frame = verifying ? null : guarded('đọc ngữ cảnh', () => readFrame(text, { seen }))
      const board = guarded('đọc trí nhớ chung', () => sizeOf(readBoard({ one, all }, p, now)))
      // A0 so đề xuất của các Agent. Dấu hiệu khẩn mà nhánh hội thoại bỏ lỡ thì bị buộc báo khẩn ở đây.
      const verdict = trace.run(orchestrator, {
        verifying,
        seen: { risk: seen.risk, evidence: (seen.mentions || []).slice(0, 2).map(describeMention) },
        signal,
        decision,
        next,
        reading: readingStatus?.status,
        supply: next.heard?.kind === 'medicine' || Boolean(next.drugReport),
        plan: Boolean(plan),
        hasSymptom: symptomsIn(text).length > 0,
        openUrgent: board?.urgent,
        // Câu trước đang hỏi xác nhận nguy hiểm thì đây là lời xác nhận.
        answering: c.phase === 'clarify' || Boolean(c.turns.at(-1).check),
      })
      if (verdict?.force) next = { ...verdict.force, reply: speakTo(verdict.force.reply, address) }

      const userTurnIndex = c.turns.length + 1
      c.turns.push(
        {
          ...msg('user', verifying ? '[Đã ẩn câu trả lời xác minh]' : text),
          signal,
          ...(answer ? { answer: answer.intent, ...(answer.check ? { guess: true } : {}) } : {}),
          ...(clean?.changes.length ? { clean: clean.text } : {}),
          ...(heard.interrupted ? { interrupted: true } : {}),
          ...(seen.primary ? { context: seen.mentions.slice(0, 4) } : {}),
          ...(frame ? { frame } : {}),
          ...(next.observation ? { observation: { ...next.observation, at: now } } : {}),
          ...(verifying ? { verified: ['ask', 'callback'].includes(next.phase) } : {}),
        },
        {
          ...msg('bot', next.reply),
          // Giai đoạn của câu hỏi này, để lùi lại đúng chỗ khi máy nghe nhầm câu trả lời.
          // Đã xác minh xong thì không lùi về bước xác minh.
          ...(active.includes(next.phase) && next.phase !== 'verify' ? { phase: next.phase } : {}),
          decision,
          ...(next.memory ? { memory: next.memory } : {}),
          ...(next.suggestions ? { suggestions: next.suggestions } : {}),
          ...(next.plan ? { plan: next.plan } : {}),
          ...(next.recall ? { recall: next.recall } : {}),
          ...(next.name ? { name: next.name } : {}),
          ...(next.source ? { source: next.source } : {}),
          ...(next.topic ? { topic: next.topic } : {}),
          ...(next.protocol ? { protocol: next.protocol } : {}),
          ...(next.drug ? { drug: next.drug } : {}),
          ...Object.fromEntries(
            ['asked', 'about', 'again', 'choice', 'waiting', 'check', 'followed', 'probe', 'calm']
              .filter((k) => next[k])
              .map((k) => [k, next[k]]),
          ),
        },
      )
      run(
        'UPDATE calls SET phase=?, failures=?,turns=? WHERE id=?',
        next.phase,
        next.failures ?? c.failures,
        JSON.stringify(c.turns),
        id,
      )
      trace.run(monitoring, () => {
        monitor.answered(asked, next.phase, now)
        return active.includes(next.phase) || (next.phase === 'case' && next.priority === 0)
      })
      let caseId = c.parent
      // Vấn đề báo giữa cuộc gọi được mở ca ngay, cuộc gọi vẫn hỏi tiếp.
      const report = next.report || (next.phase === 'case' && !next.reported ? next : null)
      if (next.reported) caseId = caseOfCall(id)?.id ?? caseId
      if (report) {
        const write = () =>
          cases.report({
            person: c.person,
            callId: id,
            now,
            issue: report.issue,
            quote: text,
            priority: report.priority,
            detail: report.detail,
            urgentAgain: true,
          })
        caseId = trace.run(
          report.priority === 0 ? emergency : followup,
          write,
          report.priority === 0 ? {} : { report: reported(report.priority) },
        ).id
        if (wav && c.phase !== 'verify') sealTurnClip(p, id, caseId, userTurnIndex, text, now, wav)
      }
      if (drug)
        guarded('ghi kết quả đối chiếu thuốc', () => {
          const {
            id: check,
            waiting,
            reason,
          } = medicines.record({
            person: p,
            callId: id,
            text,
            turn: userTurnIndex,
            now,
            check: drug.check,
            asked: next.drug?.asked ?? naming?.asked ?? 0,
            continues: Boolean(naming || (prior && (drug.check.drugs || drug.check.strength))),
          })
          // Ca của lượt này có thể do Agent khác mở. Vẫn gắn vào, để người nhận ca thấy luôn chuyện thuốc.
          if (next.drugReport || drug.check.handed || waiting)
            medicines.handOff(check, caseId, now, waiting ? reason : drug.check.reason)
        })
      if (c.phase !== 'verify') {
        const learn = () => {
          memory.learn({
            person: p,
            callId: id,
            turn: userTurnIndex,
            text,
            heard: next.heard,
            now,
            frame,
          })
          memory.summarize(c, now)
        }
        trace.run(
          context,
          () => {
            guarded('ghi trí nhớ', learn)
            return guarded('đọc trí nhớ chung', () => sizeOf(readBoard({ one, all }, p, now)))
          },
          { report: learned },
        )
        const better = next.heard?.kind === 'symptom' && next.heard.status !== 'open'
        const waiting = better && cases.findOpen({ person: c.person, issue: next.heard.text })
        if (waiting)
          event(
            waiting.id,
            now,
            'recall',
            `Cuộc gọi #${id}: người bệnh báo ${next.heard.status === 'improving' ? 'đã đỡ' : 'đã hết'} ${next.heard.text.toLowerCase()} · “${text}”. Ca vẫn mở để bác sĩ xem.`,
          )
      }
      if (next.phase === 'confirmed')
        close(
          c.parent,
          now,
          'confirm',
          (medicineCallback
            ? 'Người bệnh xác nhận đã có thuốc trong cuộc gọi #'
            : 'Người bệnh xác nhận đã được hỗ trợ trong cuộc gọi #') + id,
          { sub: 'Người bệnh', role: 'patient' },
        )
      if (c.parent && ['failed', 'pending', 'case'].includes(next.phase))
        event(c.parent, now, 'pending', 'Chưa xác nhận được kết quả. Giữ ca mở.')
      flushOutbox(db, now)
      if (!active.includes(next.phase)) settle(c.person, now, 'cuộc gọi #' + id)
      // Đúng người rồi mới dùng cách nói chuyện đã quen với họ. Lỗi ở đây không được chặn cuộc gọi.
      const style = c.phase === 'verify' && active.includes(next.phase) ? guarded('đọc cách nói chuyện', () => readStyle(all, c.person, id)) : null // prettier-ignore
      return { ...getCall(id), caseId, priority: next.priority, ragMs: c.ragMs, ...(style ? { style: { speed: style.speed, wait: style.wait } } : {}) } // prettier-ignore
    })
  }

  // Bác sĩ thêm người bệnh mới. Hồ sơ dùng ngay được cho cuộc gọi, phân loại nguy cơ và báo cáo.
  function createPerson(input, actor) {
    const text = (key, max) =>
      typeof input[key] === 'string' ? input[key].trim().replace(/\s+/g, ' ').slice(0, max) : ''
    const number = (key, min, max, name) => {
      const n = Number(input[key])
      expect(
        input[key] !== '' && Number.isInteger(n) && n >= min && n <= max,
        `${name} cần là số từ ${min} đến ${max}.`,
        422,
      )
      return n
    }
    const name = text('name', 80)
    expect(name.length >= 2 && !/\d/.test(name), 'Nhập họ tên người bệnh.', 422)
    const thisYear = new Date(clock() + 7 * 3600000).getUTCFullYear()
    const year = number('year', thisYear - 120, thisYear, 'Năm sinh')
    expect(['Nam', 'Nữ'].includes(input.sex), 'Chọn giới tính.', 422)
    const protocol = one('SELECT code,disease FROM clinical_protocols WHERE code=?', input.protocol)
    expect(protocol, 'Chọn phác đồ theo dõi.', 422)
    const med = text('med', 120)
    expect(med, 'Nhập thuốc đang dùng.', 422)
    const daily = number('daily', 1, 20, 'Số viên mỗi ngày')
    const dispensed = number('dispensed', 1, 1000, 'Số viên đã cấp')
    const days = number('days', 0, 365, 'Số ngày tới lịch khám')
    const relativeName = text('relativeName', 80)
    return tx(() => {
      const key = normalize(name)
      expect(
        !all('SELECT name FROM people WHERE year=?', year).some((p) => normalize(p.name) === key),
        'Đã có hồ sơ cùng họ tên và năm sinh.',
        409,
      )
      const id = one('SELECT max(id) AS id FROM people').id + 1
      // Mã giả danh ngẫu nhiên, không suy ra được từ tên hay số thứ tự.
      let pseudoId
      do pseudoId = 'PS-' + randomInt(100000, 1000000)
      while (one('SELECT id FROM people WHERE pseudoId=?', pseudoId))
      insertPerson({
        id,
        name,
        year,
        sex: input.sex,
        med,
        daily,
        days,
        relative: Boolean(relativeName),
        pseudoId,
        condition: text('condition', 120) || protocol.disease,
        protocol: protocol.code,
        dispensed,
        elapsedDays: 0,
        relativeName,
        consentAudio: input.consentAudio === true,
        phone: '',
        relPhone: '',
        address: '',
        region: ['north', 'central', 'south'].includes(input.region) ? input.region : 'north',
        mode: 'basic',
        followTier: input.followTier === 'close' ? 'close' : 'stable',
      })
      const now = clock()
      audit(
        now,
        actor.sub,
        actor.role,
        'cases:write',
        'create_person',
        pseudoId,
        'Thêm hồ sơ người bệnh mới',
      )
      settle(id, now, 'hồ sơ mới')
      return { id }
    })
  }

  function recordTimings(rows) {
    return tx(() => {
      for (const row of rows)
        run(
          `INSERT INTO turn_timing(callId,turn,at,engine,${FIELDS})
           VALUES(?,?,?,?,${FIELDS.map(() => '?')}) ON CONFLICT(callId,turn) DO UPDATE SET
           ${['engine', ...FIELDS].map((k) =>
             k === 'stt'
               ? 'stt=COALESCE(excluded.stt,turn_timing.stt)'
               : `${k}=COALESCE(turn_timing.${k},excluded.${k})`,
           )}`,
          row.callId,
          row.turn,
          row.at,
          row.engine ?? null,
          ...FIELDS.map((k) => row[k] ?? null),
        )
      run('DELETE FROM turn_timing WHERE at<?', clock() - 30 * dayMs)
    })
  }

  function saveQualityRun(data, actor) {
    return tx(() => {
      run(
        'INSERT INTO quality_runs(id,at,data) VALUES(?,?,?)',
        data.id,
        data.at,
        JSON.stringify(data),
      )
      // Giữ 20 lần chấm gần nhất.
      run(
        'DELETE FROM quality_runs WHERE id NOT IN (SELECT id FROM quality_runs ORDER BY at DESC,id LIMIT 20)',
      )
      audit(
        data.at,
        actor.sub,
        actor.role,
        'system:manage',
        'quality_import',
        data.id.slice(0, 8),
        `Tải kết quả chấm ${data.rows.length} câu`,
      )
    })
  }
  // Phiên trải nghiệm thực địa: mỗi mã người tham gia chỉ có một phiên.
  function saveFieldTrial(data, actor, action) {
    return tx(() => {
      const old = one('SELECT data FROM field_trials WHERE id=?', data.id)
      const version = old ? JSON.parse(old.data).version : 0
      expect(data.version === version + 1, 'Phiên vừa được sửa ở nơi khác. Tải lại trang.', 409)
      if (old) run('UPDATE field_trials SET data=? WHERE id=?', JSON.stringify(data), data.id)
      else {
        expect(!!profile(data.person), 'Không có hồ sơ mẫu mang số này.')
        expect(
          !one('SELECT id FROM field_trials WHERE code=?', data.code),
          'Mã này đã có phiên. Chọn mã khác.',
          409,
        )
        run(
          'INSERT INTO field_trials(id,code,at,data) VALUES(?,?,?,?)',
          data.id,
          data.code,
          data.at,
          JSON.stringify(data),
        )
      }
      audit(clock(), actor.sub, actor.role, 'system:manage', 'field_trial', data.code, action)
    })
  }
  function removeFieldTrial(id, code, actor) {
    return tx(() => {
      expect(one('SELECT id FROM field_trials WHERE id=?', id), 'Không có phiên này.', 404)
      run('DELETE FROM field_trials WHERE id=?', id)
      for (const row of all('SELECT id,data FROM quality_runs')) {
        const data = JSON.parse(row.data)
        if (data.source !== 'people') continue
        const rows = data.rows.filter((r) => r.speakerId !== code)
        if (rows.length === data.rows.length) continue
        if (rows.length)
          run(
            'UPDATE quality_runs SET data=? WHERE id=?',
            JSON.stringify({ ...data, rows }),
            row.id,
          )
        else run('DELETE FROM quality_runs WHERE id=?', row.id)
      }
      audit(
        clock(),
        actor.sub,
        actor.role,
        'system:manage',
        'field_withdraw',
        code,
        'Rút đồng ý, xóa phiên và các câu đã chấm',
      )
    })
  }
  // Câu đối chiếu chưa ai xác nhận chỉ giữ 30 ngày. Câu bác sĩ đã gán nhãn được giữ để huấn luyện.
  function saveModelCheck({ id, at, ...data }) {
    return tx(() => {
      run('INSERT INTO model_checks(id,at,data) VALUES(?,?,?)', id, at, JSON.stringify(data))
      run('DELETE FROM model_checks WHERE label IS NULL AND at<?', clock() - 30 * dayMs)
      run(
        'DELETE FROM model_checks WHERE label IS NULL AND id NOT IN (SELECT id FROM model_checks ORDER BY at DESC,id LIMIT 5000)',
      )
    })
  }
  const auditCheck = (actor, action, target, detail) =>
    audit(clock(), actor.sub, actor.role, 'clinical:review', action, target, detail)
  function labelModelCheck(id, label, actor) {
    return tx(() => {
      expect(one('SELECT id FROM model_checks WHERE id=?', id), 'Không có câu này.', 404)
      run('UPDATE model_checks SET label=? WHERE id=?', label, id)
      auditCheck(actor, 'model_label', id.slice(0, 8), 'Xác nhận nhãn ' + label)
    })
  }
  function removeModelCheck(id, actor) {
    return tx(() => {
      expect(one('SELECT id FROM model_checks WHERE id=?', id), 'Không có câu này.', 404)
      run('DELETE FROM model_checks WHERE id=?', id)
      auditCheck(actor, 'model_remove', id.slice(0, 8), 'Xóa câu khỏi dữ liệu đối chiếu')
    })
  }
  function exportModelChecks(actor) {
    return tx(() => {
      const rows = all('SELECT * FROM model_checks WHERE label IS NOT NULL ORDER BY at,id')
      auditCheck(actor, 'model_export', 'JSON', `Xuất ${rows.length} câu đã xác nhận`)
      return rows.map(({ id, label, data }) => ({ id, label, ...JSON.parse(data) }))
    })
  }
  // Vết Agent chỉ giữ 30 ngày và 5.000 lượt. Lượt có thêm bước đến muộn thì ghi đè.
  function saveAgentRuns(rows) {
    return tx(() => {
      for (const { id, session, seq, at, ...data } of rows) {
        // Lần ghi đến muộn không được đè phiên bản mới hơn của cùng một lượt.
        const old = one('SELECT data FROM agent_runs WHERE id=?', id)
        if (old && (JSON.parse(old.data).rev || 0) > (data.rev || 0)) continue
        run(
          `INSERT INTO agent_runs(id,session,seq,at,data) VALUES(?,?,?,?,?)
           ON CONFLICT(id) DO UPDATE SET data=excluded.data`,
          id,
          session,
          seq,
          at,
          JSON.stringify(data),
        )
      }
      run('DELETE FROM agent_runs WHERE at<?', clock() - 30 * dayMs)
      run(
        'DELETE FROM agent_runs WHERE id NOT IN (SELECT id FROM agent_runs ORDER BY at DESC,seq DESC LIMIT 5000)',
      )
    })
  }
  function removeQualityRun(id, actor) {
    return tx(() => {
      expect(one('SELECT id FROM quality_runs WHERE id=?', id), 'Không có lần chấm này.', 404)
      run('DELETE FROM quality_runs WHERE id=?', id)
      audit(
        clock(),
        actor.sub,
        actor.role,
        'system:manage',
        'quality_remove',
        id.slice(0, 8),
        'Xóa kết quả chấm',
      )
    })
  }

  // Những câu trợ lý có khả năng nói ngay sau đây, để tạo giọng đọc trong lúc người bệnh còn nghe.
  // Chỉ lấy từ kế hoạch hỏi của chính cuộc gọi, không đoán ý người bệnh.
  function nextLines(id) {
    const c = getCall(id)
    const plan = active.includes(c.phase) && c.phase !== 'verify' ? c.turns.at(-1).plan : null
    const address = addressOf(profile(c.person), clock(), memory.addressChoice(c.person))
    if (!plan) return { address, lines: [] }
    const ahead = plan.items
      .slice(0, 2)
      .map((x) => x.say.replace(/^Dạ, (.)/, (_, a) => a.toUpperCase()))
    const ending = plan.items.length < 2 ? plan.close : []
    return { address, lines: [...ahead, ...ending].map((s) => speakTo(s, address)) }
  }

  // Máy đổ chuông quá lâu mà chưa ai nghe thì tính là cuộc gọi nhỡ, để không giữ máy bận mãi.
  function ringOut() {
    const limit =
      clock() - monitorSettings(all('SELECT key,value FROM clinical_config')).callbackRingSec * 1000
    const waiting = all(
      "SELECT id,turns FROM calls WHERE phase='verify' AND created<? ORDER BY id DESC LIMIT 50",
      limit,
    ).filter((c) => {
      const turns = JSON.parse(c.turns)
      return turns[0].ring && turns.length === 1 && !monitor.watchOf(c.id)
    })
    for (const c of waiting) noAnswer(c.id)
    return waiting.map((c) => c.id)
  }

  function noAnswer(id) {
    return tx(() => {
      const c = getCall(id)
      expect(
        c.phase === 'verify' && c.turns.length === 1,
        'Chỉ ghi nhận không bắt máy trước khi người nghe trả lời.',
        409,
      )
      const now = clock()
      // Lượt tự gọi lại có lịch thử lại riêng.
      if (c.turns[0].callback) {
        run("UPDATE calls SET phase='missed' WHERE id=?", id)
        monitor.missed(c, now, 'người bệnh chưa nghe máy')
        flushOutbox(db, now)
        return getCall(id)
      }
      const p = profile(c.person)
      const lastAnswered =
        one(
          "SELECT max(id) m FROM calls WHERE person=? AND id<? AND phase NOT IN ('missed','verify','ended')",
          c.person,
          id,
        )?.m || 0
      const streak =
        one(
          "SELECT count(*) n FROM calls WHERE person=? AND id>? AND id<? AND phase='missed'",
          c.person,
          lastAnswered,
          id,
        ).n + 1
      const watchCase = one(
        "SELECT id FROM cases WHERE person=? AND status!='closed' AND priority<=1 LIMIT 1",
        c.person,
      )

      // Vietnam calendar days (UTC+7), using the start of each call.
      const today = Math.floor((c.created + 7 * 3600000) / dayMs) * dayMs - 7 * 3600000
      const consecutiveDays =
        streak > 1 &&
        one(
          "SELECT id FROM calls WHERE person=? AND id>? AND id<? AND phase='missed' AND created>=? AND created<? LIMIT 1",
          c.person,
          lastAnswered,
          id,
          today - dayMs,
          today,
        )
      let note
      let caseId = c.parent
      if (streak === 1) {
        note = watchCase
          ? 'S1 (lần 1 · hồ sơ đang theo dõi sát): Không bắt máy. Bỏ bước chờ dài, hẹn gọi lại sau 30 phút và chuẩn bị báo người thân.'
          : 'S1 (lần 1): Không bắt máy. Hệ thống hẹn tự động gọi lại sau 15 phút.'
      } else if (!consecutiveDays && streak === 2) {
        if (watchCase && p.relative) {
          note = `S1 (lần 2 · hồ sơ theo dõi sát): Đã nhắn người thân (${p.relativeName || 'đã đăng ký'}) chưa liên lạc được — ghi rõ chưa phải báo khẩn.`
          enqueueOutbox(now, 's1.relative_non_urgent', id, {
            person: c.person,
            relativeName: p.relativeName,
            streak,
          })
        } else if (watchCase) {
          note =
            'S1 (lần 2 · hồ sơ theo dõi sát): Hồ sơ chưa đăng ký người thân — chuyển mở ca sớm nếu tiếp tục không gặp.'
        } else {
          note =
            'S1 (lần 2): Không bắt máy. Hẹn gọi lại sau 60 phút kèm gửi SMS nhắc bác (mô phỏng).'
          enqueueOutbox(now, 's1.sms_reminder', id, { person: c.person, pseudoId: p.pseudoId })
        }
      } else if (!consecutiveDays && streak === 3) {
        if (p.relative) {
          note = `S1 (lần 3 trong ngày): Đã nhắn người thân (${p.relativeName || 'đã đăng ký'}) là chưa liên lạc được — ghi rõ chưa phải báo khẩn.`
          enqueueOutbox(now, 's1.relative_non_urgent', id, {
            person: c.person,
            relativeName: p.relativeName,
            streak,
          })
        } else {
          note =
            'S1 (lần 3 trong ngày): Chưa liên lạc được, hồ sơ không có người thân đăng ký — theo dõi sang ngày thứ hai.'
        }
      } else {
        const reason = consecutiveDays
          ? '2 ngày liên tiếp không gặp'
          : streak + ' lần nhỡ liên tiếp'
        const existing =
          c.parent ||
          one(
            "SELECT id FROM cases WHERE person=? AND status!='closed' AND issue=? ORDER BY id DESC LIMIT 1",
            c.person,
            'Không liên lạc được nhiều lần',
          )?.id
        note =
          'S1 (' +
          reason +
          '): ' +
          (existing
            ? 'Tiếp tục theo dõi tại ca #' + existing + '.'
            : 'Đã mở ca ưu tiên để bác sĩ kiểm tra.')
        caseId =
          existing ||
          open(
            c.person,
            id,
            now,
            'Không liên lạc được nhiều lần',
            'Không bắt máy sau chuỗi gọi nhắc S1 (' + reason + ')',
            1,
            note,
            false,
          )
        if (existing && !c.parent) event(existing, now, 'missed', note)
      }
      if (c.parent) {
        event(c.parent, now, 'missed', `Gọi lại xác nhận #${id} không bắt máy (lần ${streak}).`)
      }
      c.turns.push(msg('bot', note))
      run("UPDATE calls SET phase='missed',turns=? WHERE id=?", JSON.stringify(c.turns), id)
      flushOutbox(db, now)
      settle(c.person, now, 'cuộc gọi nhỡ #' + id)
      return { ...getCall(id), caseId, streak }
    })
  }

  // Chế độ mở rộng qua cổng G2: nhận số đo từ đồng hồ thông minh hoặc máy đo huyết áp tại nhà.
  function saveWellness(person, data, actor, now, origin) {
    const values = valuesOf(data)
    const day = parseDay(data.date, now)
    const written = []
    for (const [key, value] of Object.entries(values)) {
      const existing = one(
        'SELECT amount,origin FROM wellness WHERE person=? AND metric=? AND day=?',
        person.id,
        key,
        day,
      )
      if (existing && existing.amount === value) continue
      if (existing && ['manual', 'call'].includes(origin) && data.replace !== true)
        throw Object.assign(Error('Ngày này đã có số liệu. Chọn xác nhận sửa để thay giá trị.'), {
          status: 409,
        })
      if (['manual', 'call'].includes(existing?.origin) && !['manual', 'call'].includes(origin))
        continue
      run(
        'INSERT INTO wellness(person,metric,day,amount,origin,entered) VALUES(?,?,?,?,?,?) ON CONFLICT(person,metric,day) DO UPDATE SET amount=excluded.amount,origin=excluded.origin,entered=excluded.entered',
        person.id,
        key,
        day,
        value,
        origin,
        now,
      )
      audit(
        now,
        actor.sub,
        actor.role,
        ['manual', 'call'].includes(origin) ? 'records:clinical' : 'device:ingest',
        existing ? 'wellness_correct' : 'wellness_create',
        person.pseudoId || String(person.id),
        [day, key, existing?.amount ?? '—', value, origin].join(' · '),
      )
      written.push(key)
    }
    return written
  }

  function addWellness(data, actor) {
    return tx(() => {
      const person = profile(data.person)
      expect(person, 'Không tìm thấy hồ sơ.', 404)
      expect(Object.keys(valuesOf(data)).length, 'Cần nhập cân nặng hoặc số giờ ngủ.')
      const now = clock()
      let origin = 'manual'
      if (data.callId !== undefined || data.turn !== undefined) {
        expect(
          Number.isSafeInteger(data.callId) &&
            data.callId > 0 &&
            Number.isSafeInteger(data.turn) &&
            data.turn > 0,
          'Cần mã cuộc gọi và số thứ tự lượt lời hợp lệ.',
          422,
        )
        const c = getCall(data.callId)
        expect(c, 'Không tìm thấy cuộc gọi.', 404)
        const draft = c.turns[data.turn - 1]?.observation
        expect(
          c.person === person.id &&
            draft &&
            data[draft.key] === draft.value &&
            Object.keys(valuesOf(data)).length === 1,
          'Số đo không còn khớp lời kể gốc.',
          409,
        )
        origin = 'call'
        audit(
          now,
          actor.sub,
          actor.role,
          'records:clinical',
          'confirm_spoken_measure',
          person.pseudoId,
          'Cuộc gọi #' + c.id + ' · Lượt ' + data.turn,
        )
      }
      return { written: saveWellness(person, data, actor, now, origin) }
    })
  }
  function requestReview(personId, actor) {
    return tx(() => {
      const person = profile(personId)
      expect(person, 'Không tìm thấy hồ sơ.', 404)
      const now = clock(),
        issue = 'Đối chiếu cân nặng và giấc ngủ'
      const existing = one(
        "SELECT id FROM cases WHERE person=? AND issue=? AND status!='closed' ORDER BY id DESC LIMIT 1",
        personId,
        issue,
      )
      if (existing) return { caseId: existing.id, created: false }
      const view = wellnessView(db, personId, protocolLimits(person.protocol).cusumH, now)
      const values = view.metrics
        .filter((m) => m.latest !== null)
        .map(
          (m) =>
            m.label +
            ' (' +
            m.latestDay +
            '): ' +
            m.latest +
            ' ' +
            m.unit +
            (m.change === null
              ? ''
              : ' · Chênh hai tuần ' + (m.change > 0 ? '+' : '') + m.change + ' ' + m.unit),
        )
      expect(values.length, 'Chỉ tạo phiếu khi hồ sơ có số đo đã lưu.')
      const id = open(
        personId,
        null,
        now,
        issue,
        values.join('. '),
        2,
        'Nhân viên yêu cầu đối chiếu số liệu trong nhật ký 60 ngày.',
      )
      audit(now, actor.sub, actor.role, 'cases:write', 'wellness_request', String(id), issue)
      flushOutbox(db, now)
      return { caseId: id, created: true }
    })
  }
  function ingestDeviceReading(data, actor = { sub: 'Cổng thiết bị', role: 'device_gateway' }) {
    const { person: personId, sys, dia, pulse, source = 'bp_monitor' } = data
    return tx(() => {
      expect(Number.isSafeInteger(personId) && personId > 0, 'Thiếu mã hồ sơ.', 422)
      const p = profile(personId)
      expect(p, 'Không tìm thấy hồ sơ người bệnh.', 404)
      const values = valuesOf(data)
      const weight = values.weightKg || 0
      const now = clock()
      const cleanSource = ['smartwatch', 'scale', 'bp_monitor'].includes(source)
        ? source
        : 'bp_monitor'
      const hasBp = sys !== undefined || dia !== undefined
      expect(hasBp || pulse === undefined, 'Vui lòng gửi mạch cùng cặp huyết áp.', 422)
      expect(hasBp || Object.keys(values).length, 'Không có số đo hợp lệ.')
      if (hasBp && data.date !== undefined)
        expect(
          parseDay(data.date, now) === parseDay(undefined, now),
          'Chỉ nhận huyết áp theo thời điểm hiện tại.',
        )
      const written = Object.keys(values).length
        ? saveWellness(p, data, actor, now, cleanSource)
        : []
      run("UPDATE people SET mode='extended' WHERE id=?", personId)
      if (p.pseudoId) run("UPDATE d2_clinical SET mode='extended' WHERE pseudoId=?", p.pseudoId)
      if (!hasBp) return { written, caseId: null }
      if (pulse !== undefined)
        expect(Number.isInteger(pulse) && pulse > 0 && pulse <= 350, 'Mạch không hợp lệ.')
      expect(
        Number.isInteger(sys) &&
          Number.isInteger(dia) &&
          sys >= 60 &&
          sys <= 260 &&
          dia >= 35 &&
          dia <= 170 &&
          sys > dia,
        'Chỉ số huyết áp từ thiết bị không hợp lệ.',
      )
      run(
        'INSERT INTO readings(person,at,sys,dia,pulse,weight,source) VALUES(?,?,?,?,?,?,?)',
        personId,
        now,
        sys,
        dia,
        pulse ?? null,
        Number(weight) || 0,
        cleanSource,
      )
      const series = all(
        'SELECT at,sys,dia FROM readings r WHERE person=? AND id>COALESCE((SELECT after_id FROM baseline_resets WHERE person=r.person),0) ORDER BY at,id',
        personId,
      )
      const analysis = analyzeReadings(series, protocolLimits(p.protocol))
      const sourceLabel = cleanSource === 'smartwatch' ? 'Đồng hồ thông minh' : 'Máy đo tại nhà'
      audit(
        now,
        sourceLabel,
        'device_gateway',
        'device:ingest',
        'ingest_vitals',
        p.pseudoId || `NB-${personId}`,
        `${sys}/${dia} mmHg` + (pulse ? ' · mạch ' + pulse : ''),
      )

      let caseId = null
      if (analysis.status !== 'normal') {
        const prio = analysis.status === 'urgent' ? 0 : 1
        const issue =
          analysis.status === 'urgent'
            ? `Cơn huyết áp nguy kịch từ ${sourceLabel.toLowerCase()} (${sys}/${dia} mmHg)`
            : analysis.status === 'threshold'
              ? `Thiết bị báo huyết áp vượt ngưỡng (${sys}/${dia} mmHg)`
              : `Xu hướng huyết áp tăng chậm từ thiết bị (CUSUM ${analysis.cusum}/${analysis.threshold})`
        const quote = `[${sourceLabel}] Huyết áp ${sys}/${dia} mmHg${pulse ? ', mạch ' + pulse + ' lần/phút' : ''}${weight ? `, cân nặng ${weight} kg` : ''}.`
        const callId = insertCall(personId, now, 'case', [
          msg('bot', `Ghi nhận dữ liệu tự động qua cổng G2 (${sourceLabel}).`),
          msg('user', quote),
          msg('bot', 'Đã chuyển cảnh báo sang hàng đợi bác sĩ trực.'),
        ])
        caseId = cases.report({
          person: personId,
          callId,
          now,
          issue,
          quote,
          priority: prio,
          detail: analysis.baseline
            ? `Mốc riêng 21 lần đầu: ${analysis.baseline.sys}/${analysis.baseline.dia} mmHg · CUSUM ${analysis.cusum}/h=${analysis.threshold}`
            : 'Vượt ngưỡng tuyệt đối của phác đồ bác sĩ duyệt.',
        }).id
        enqueueOutbox(now, 'device.alert', caseId, {
          source: sourceLabel,
          issue,
          reading: `${sys}/${dia} mmHg`,
        })
        flushOutbox(db, now)
      }
      settle(personId, now, 'số đo từ ' + sourceLabel.toLowerCase())
      return { vitals: analysis, caseId, written }
    })
  }

  function openAudioClip(clipId, actor = demoDoctor.sub, role = demoDoctor.role) {
    const clip = one('SELECT * FROM d3_clips WHERE clipId=?', clipId)
    expect(clip, 'Không tìm thấy siêu dữ liệu đoạn ghi âm.', 404)
    const keyRow = one('SELECT * FROM d3_keys WHERE clipId=?', clipId)
    const now = clock()
    try {
      const wav = audioVault.unseal(clipId, keyRow, now)
      audit(
        now,
        actor,
        role,
        'audio:decrypt',
        'decrypt_d3_clip',
        clipId,
        `Giải mã AES-256-GCM cho hồ sơ ẩn danh ${clip.pseudoId}`,
      )
      return wav
    } catch (e) {
      audit(now, actor, role, 'audio:decrypt', 'decrypt_denied', clipId, e.message)
      throw e
    }
  }

  function shredAudioKey(clipId, actor = demoAdmin.sub, role = demoAdmin.role) {
    return tx(() => {
      const keyRow = one('SELECT * FROM d3_keys WHERE clipId=?', clipId)
      expect(keyRow, 'Không tìm thấy khóa đoạn ghi âm.', 404)
      expect(!keyRow.destroyedAt, 'Khóa của đoạn ghi âm này đã được hủy trước đó.', 409)
      const now = clock()
      run('UPDATE d3_keys SET keyHex=NULL, ivHex=NULL, destroyedAt=? WHERE clipId=?', now, clipId)
      audioVault.removeBlob(clipId)
      audit(
        now,
        actor,
        role,
        'system:manage',
        'crypto_shred_c3',
        clipId,
        'Đã hủy khóa AES-256-GCM trong C3 và xóa tệp mã hóa D3',
      )
      return { clipId, destroyedAt: now }
    })
  }

  // Ai đã mở hồ sơ, cuộc gọi hoặc ca nào. Chỉ ghi mã, không ghi tên hay nội dung.
  function recordAccess({ kind, id, outcome = 'view' }, { sub: actor, role } = {}) {
    const now = clock()
    if (outcome !== 'view') {
      audit(now, actor || '', role || '', 'auth', outcome, String(kind), '')
      return { at: now }
    }
    const owner =
      kind === 'people'
        ? id
        : one(`SELECT person FROM ${kind === 'cases' ? 'cases' : 'calls'} WHERE id=?`, id)?.person
    const code = { people: 'Hồ sơ', calls: 'Cuộc gọi', cases: 'Ca' }[kind] + ' #' + id
    audit(
      now,
      actor,
      role,
      'records:read',
      'view_record',
      (owner && profile(owner)?.pseudoId) || `NB-${owner ?? id}`,
      `Đã mở ${code}`,
    )
    return { at: now }
  }

  // Xóa những gì đã quá hạn theo bảng ở retention.js.
  function applyRetention(now = clock()) {
    return tx(() => {
      const removed = sweep((sql, ...args) => db.prepare(sql).run(...args), now)
      const text = Object.entries(removed).map(([key, n]) => `${key}: ${n}`)
      if (text.length)
        audit(
          now,
          'Hệ thống lưu trữ',
          'system',
          'system:retention',
          'retention',
          'policy',
          text.join(', '),
        )
      return removed
    })
  }

  // Người bệnh yêu cầu xóa dữ liệu. Bác sĩ gõ lại họ tên để tránh xóa nhầm người.
  function erasePerson(id, confirmName, actor = demoDoctor) {
    const clips = tx(() => {
      const p = profile(id)
      expect(p && p.mode !== 'erased', 'Không tìm thấy hồ sơ.', 404)
      expect(
        typeof confirmName === 'string' && normalize(confirmName) === normalize(p.name),
        'Họ tên nhập lại chưa khớp.',
        422,
      )
      expect(
        !one("SELECT id FROM cases WHERE person=? AND status!='closed'", id),
        'Người bệnh còn ca đang mở. Hãy xử lý xong ca trước khi xóa.',
        409,
      )
      expect(
        !one(
          "SELECT id FROM calls WHERE person=? AND phase IN ('verify','ask','clarify','follow','count','callback')",
          id,
        ),
        'Người bệnh đang trong cuộc gọi.',
        409,
      )
      const now = clock()
      const rows = all(
        'SELECT k.clipId FROM d3_keys k JOIN d3_clips c ON c.clipId=k.clipId WHERE c.pseudoId=? AND k.destroyedAt IS NULL',
        p.pseudoId,
      )
      for (const { clipId } of rows)
        run('UPDATE d3_keys SET keyHex=NULL,ivHex=NULL,destroyedAt=? WHERE clipId=?', now, clipId)
      erase({ run, all }, p)
      audit(
        now,
        actor.sub,
        actor.role,
        'clinical:review',
        'erase_person',
        p.pseudoId || `NB-${id}`,
        `Xóa dữ liệu theo yêu cầu người bệnh, hủy ${rows.length} khóa ghi âm`,
      )
      return rows
    })
    for (const { clipId } of clips) audioVault.removeBlob(clipId)
    return { erased: id, clips: clips.length }
  }

  // Tự động quét hủy khóa C3 & xóa tệp ghi âm D3 quá thời hạn lưu trữ (Mục 5.3 & Luật 91/2025/QH15 Điều 14).
  function purgeExpiredAudio(now = clock()) {
    return tx(() => {
      const expired = all(
        'SELECT clipId FROM d3_keys WHERE destroyedAt IS NULL AND expiresAt <= ?',
        now,
      )
      for (const row of expired) {
        run(
          'UPDATE d3_keys SET keyHex=NULL, ivHex=NULL, destroyedAt=? WHERE clipId=?',
          now,
          row.clipId,
        )
        audioVault.removeBlob(row.clipId)
        audit(
          now,
          'Hệ thống lưu trữ (C3)',
          'system',
          'system:retention',
          'auto_shred_expired_c3',
          row.clipId,
          'Tự động hủy khóa C3 & xóa tệp D3 hết hạn lưu trữ theo Luật 91/2025/QH15 Điều 14',
        )
      }
      return { purged: expired.length, clipIds: expired.map((r) => r.clipId) }
    })
  }

  function updateGovernance({ protocol, roster }, actor = protocol ? demoDoctor : demoAdmin) {
    return tx(() => {
      const now = clock()
      if (protocol) {
        const cur = one('SELECT * FROM clinical_protocols WHERE code=?', protocol.code)
        expect(cur, 'Không tìm thấy mã phác đồ.', 404)
        const alertMax = Number(protocol.alertSysMax) || cur.alertSysMax
        const urgentMax = Number(protocol.urgentSysMax) || cur.urgentSysMax
        const cusumH = Number(protocol.cusumH) || cur.cusumH
        expect(
          alertMax >= 135 &&
            alertMax <= 175 &&
            urgentMax > alertMax &&
            urgentMax <= 210 &&
            cusumH >= 5 &&
            cusumH <= 16,
          'Ngưỡng huyết áp hoặc CUSUM nằm ngoài phạm vi an toàn lâm sàng.',
        )
        const nextVer = (Number(cur.version) + 0.1).toFixed(1)
        const questions =
          Array.isArray(protocol.questions) && protocol.questions.length
            ? JSON.stringify(
                protocol.questions
                  .map((s) => String(s).trim())
                  .filter(Boolean)
                  .slice(0, 6),
              )
            : cur.questions
        run(
          `UPDATE clinical_protocols
           SET alertSysMax=?, urgentSysMax=?, cusumH=?, version=?, updatedAt=?, questions=?
           WHERE code=?`,
          alertMax,
          urgentMax,
          cusumH,
          nextVer,
          new Date(now).toISOString().slice(0, 10),
          questions,
          protocol.code,
        )
        run('UPDATE risk_state SET checked=0')
        audit(
          now,
          actor.sub,
          actor.role,
          'governance:write',
          'approve_protocol_c4',
          `${protocol.code} -> v${nextVer}`,
          `Cập nhật ngưỡng cảnh báo ${alertMax}/${urgentMax} mmHg, CUSUM h=${cusumH}`,
        )
      }
      if (roster && typeof roster === 'object') {
        const allowed = [
          'facilityName',
          'voiceBrandname',
          'callerNumber',
          'primaryDoctor',
          'backupDoctor',
          'healthStation',
          'hospitalHotline',
        ]
        const setCfg = db.prepare('INSERT OR REPLACE INTO clinical_config(key,value) VALUES(?,?)')
        for (const k of allowed) {
          if (typeof roster[k] === 'string' && roster[k].trim()) {
            setCfg.run(k, roster[k].trim().slice(0, 100))
          }
        }
        if (roster.backupEscalateSec !== undefined) {
          const sec = Number(roster.backupEscalateSec)
          expect(
            Number.isInteger(sec) && sec >= BACKUP_LIMITS[0] && sec <= BACKUP_LIMITS[1],
            `Thời hạn chuyển dự phòng từ ${BACKUP_LIMITS[0]} đến ${BACKUP_LIMITS[1]} giây.`,
          )
          setCfg.run('backupEscalateSec', String(sec))
        }
        for (const [key, [, min, max, label]] of Object.entries(MONITOR_SETTINGS)) {
          if (roster[key] === undefined) continue
          const value = Number(roster[key])
          expect(
            Number.isInteger(value) && value >= min && value <= max,
            `${label}: chọn từ ${min} đến ${max}.`,
          )
          setCfg.run(key, String(value))
        }
        audit(
          now,
          actor.sub,
          actor.role,
          'system:manage',
          'update_oncall_roster',
          'oncall_roster',
          'Cập nhật danh sách phân ca trực và đầu số hiển thị Voice Brandname',
        )
      }
      return { ok: true }
    })
  }

  // 5 tình huống xử lý khi người bệnh gặp nguy hiểm theo Bảng Mục 5.1 & Hình 7.
  function handleEmergencyContext(callId, scenario) {
    return tx(() => {
      const c = getCall(callId)
      const cs = caseOfCall(callId)
      expect(
        cs && cs.priority === 0 && cs.status !== 'closed',
        'Chỉ áp dụng cho cuộc gọi đang có ca khẩn cấp.',
        409,
      )
      const now = clock()
      let reply, logNote, topic
      switch (scenario) {
        case 'someone_calling_115':
          reply =
            'Dạ, cháu xin kết thúc cuộc gọi ngay để nhường đường dây cho nhà mình gọi 115. Bác sĩ trực sẽ gọi lại kiểm tra sau 2 phút ạ.'
          logNote =
            'Có người bên cạnh đang gọi 115 · Đã nhường đường dây, hẹn bác sĩ gọi lại sau 2 phút.'
          topic = 'urgent.callback_2m'
          break
        case 'alone':
          reply =
            'Cháu đang giữ đường dây với bác và nối bác sĩ trực vào ngay. Người trực sẽ gọi 115 theo địa chỉ của bác và báo người thân gần nhất cùng trạm y tế.'
          logNote =
            'Người bệnh ở một mình · Giữ đường dây nối người trực, gọi 115 địa phương và báo trạm y tế.'
          topic = 'urgent.alone_bridge'
          break
        case 'dropped':
          reply =
            '[S4] Phát hiện rớt máy trong ca khẩn · Đã gửi lệnh yêu cầu người trực gọi lại trong 45 giây không chờ người bệnh gọi.'
          logNote =
            'Rớt máy khi đang khẩn · S4 giữ địa chỉ trong RAM, yêu cầu người trực gọi lại trong 45 giây.'
          topic = 'urgent.dropped_45s'
          break
        case 'no_answer_45s':
          reply =
            'Bác gọi ngay số cấp cứu 115 giúp cháu nhé. Hệ thống S4 đã chuyển tiếp cảnh báo tới người trực dự phòng và trạm y tế địa phương.'
          logNote =
            'Quá 45 giây chưa có người nhận · Trợ lý đọc số 115 cho người bệnh, S4 báo người dự phòng và trạm y tế.'
          topic = 'urgent.backup'
          break
        default:
          throw Object.assign(new Error('Tình huống xử lý khẩn không hợp lệ.'), { status: 400 })
      }
      c.turns.push(msg('bot', reply))
      run('UPDATE calls SET turns=? WHERE id=?', JSON.stringify(c.turns), callId)
      event(cs.id, now, 's4_' + scenario, logNote)
      enqueueOutbox(now, topic, cs.id, { callId, scenario })
      // Đã nhường đường dây cho 115 thì im lặng là bình thường, ngừng hỏi lại.
      const watch = monitor.watchOf(callId)
      if (scenario === 'someone_calling_115' && watch) monitor.finish(watch, now, 'yield')
      if (scenario === 'no_answer_45s') {
        if (!one("SELECT id FROM events WHERE caseId=? AND action='backup'", cs.id))
          event(cs.id, now, 'backup', 'Báo người trực dự phòng và trạm y tế (mô phỏng)')
      }
      flushOutbox(db, now)
      return { ...getCall(callId), caseId: cs.id, scenario, logNote }
    })
  }

  function applySmartReader(personId, parsed, mode = 'vnpt_sandbox', pending = null) {
    return tx(() => {
      const p = profile(personId)
      expect(p, 'Không tìm thấy hồ sơ người bệnh.', 404)
      if (pending)
        expect(
          ['med', 'daily', 'dispensed', 'days', 'elapsedDays', 'condition', 'pseudoId'].every(
            (k) => pending.before[k] === p[k],
          ),
          'Hồ sơ đã thay đổi. Vui lòng đọc lại đơn.',
          409,
        )
      resetIfChanged(p, parsed)
      // Bệnh nền có thể đổi theo đơn nên cần rà lại mức nguy cơ.
      run('UPDATE risk_state SET checked=0 WHERE person=?', personId)
      const now = clock()
      run(
        'UPDATE people SET med=?,daily=?,dispensed=?,days=?,elapsedDays=0,condition=COALESCE(?,condition) WHERE id=?',
        parsed.med,
        parsed.daily,
        parsed.dispensed,
        parsed.days,
        parsed.condition || null,
        personId,
      )
      if (p.pseudoId) {
        run(
          'UPDATE d2_clinical SET med=?,daily=?,dispensed=?,days=?,elapsedDays=0,condition=COALESCE(?,condition) WHERE pseudoId=?',
          parsed.med,
          parsed.daily,
          parsed.dispensed,
          parsed.days,
          parsed.condition || null,
          p.pseudoId,
        )
      }
      const refId = `SR-${String(personId).padStart(4, '0')}`
      const detail = `Đọc đơn giấy cho NB-${String(personId).padStart(4, '0')}: ${parsed.med} (${parsed.daily} viên/ngày · cấp ${parsed.dispensed} viên · tái khám sau ${parsed.days} ngày)`
      run(
        'INSERT INTO vnpt_logs(at,service,action,refId,mode,detail) VALUES(?,?,?,?,?,?)',
        now,
        mode === 'offline_review' ? 'Đối chiếu cục bộ' : 'VNPT SmartReader',
        'ocr_prescription',
        refId,
        mode,
        detail,
      )
      audit(
        now,
        pending?.actor || 'VNPT SmartReader OCR',
        pending?.role || 'doctor',
        pending?.role === 'nurse' ? 'prescriptions:check' : 'records:clinical',
        mode === 'offline_review' ? 'offline_prescription_confirm' : 'vnpt_smartreader_sync',
        p.pseudoId || refId,
        detail,
      )
      return { person: profile(personId), extracted: parsed, refId }
    })
  }

  function recordVnptEvent(service, action, refId, mode, detail, caseId = null) {
    return tx(() => {
      const now = clock()
      run(
        'INSERT INTO vnpt_logs(at,service,action,refId,mode,detail) VALUES(?,?,?,?,?,?)',
        now,
        service,
        action,
        refId,
        mode,
        detail,
      )
      if (caseId && getCase(caseId)) {
        event(caseId, now, 'vnpt_his', detail)
      }
      audit(now, service, 'system', 'system:integration', action, refId, detail)
      return { refId, at: now }
    })
  }

  function readings(personId) {
    return all(
      'SELECT at,sys,dia,pulse,weight,source,callId FROM readings r WHERE person=? AND id>COALESCE((SELECT after_id FROM baseline_resets WHERE person=r.person),0) ORDER BY at,id',
      personId,
    )
  }

  function state() {
    return {
      people: rosterToLoad,
      now: clock(),
      cases: all('SELECT * FROM cases ORDER BY priority,created DESC'),
      calls: all('SELECT id,person,created,phase,parent FROM calls ORDER BY id DESC'),
      events: all('SELECT * FROM events ORDER BY id DESC'),
    }
  }

  return {
    db,
    state,
    getCall,
    profile,
    protocolLimits,
    getCase,
    readings,
    start,
    respond(id, text, ...args) {
      return withInspection(typeof text === 'string' ? text.trim() : text, () =>
        respond(id, text, ...args),
      )
    },
    recordTimings,
    saveQualityRun,
    removeQualityRun,
    trace,
    saveAgentRuns,
    saveModelCheck,
    labelModelCheck,
    removeModelCheck,
    exportModelChecks,
    saveFieldTrial,
    removeFieldTrial,
    nextLines,
    createPerson,
    noAnswer,
    ringOut,
    addWellness,
    requestReview,
    ingestDeviceReading,
    openAudioClip,
    shredAudioKey,
    purgeExpiredAudio,
    sentTurn,
    recordAccess,
    applyRetention,
    erasePerson,
    updateGovernance,
    applySmartReader,
    importHis(rows) {
      return tx(() => {
        let updated = 0
        for (const row of rows) {
          const p = one('SELECT id,pseudoId,med,daily FROM people WHERE pseudoId=?', row.pseudoId)
          expect(
            p &&
              row.pseudoId &&
              typeof row.med === 'string' &&
              row.med.trim() &&
              row.med.length <= 120 &&
              Number.isInteger(row.daily) &&
              row.daily > 0 &&
              Number.isInteger(row.days) &&
              row.days >= 0 &&
              Number.isInteger(row.dispensed) &&
              row.dispensed >= 0 &&
              Number.isInteger(row.elapsedDays) &&
              row.elapsedDays >= 0,
            'Bản ghi HIS không hợp lệ hoặc chưa ghép hồ sơ.',
            422,
          )
          resetIfChanged(p, row)
          for (const table of ['people', 'd2_clinical'])
            run(
              'UPDATE ' +
                table +
                ' SET med=?,daily=?,days=?,dispensed=?,elapsedDays=? WHERE pseudoId=?',
              row.med,
              row.daily,
              row.days,
              row.dispensed,
              row.elapsedDays,
              row.pseudoId,
            )
          updated++
        }
        return updated
      })
    },
    recordVnptEvent,
    handleEmergencyContext,
    // Chỉ chạy trong bản diễn thử. Không biến sự im lặng thành lời kể hay chẩn đoán.
    checkResponse: (id, version) =>
      tx(() => {
        const call = getCall(id)
        // Cuộc gọi có giám sát thật thì không dùng mốc minh họa này.
        if (call.turns.length !== version || monitor.watchOf(id)) return null
        const now = clock()
        if (call.phase === 'case') {
          const cs = caseOfCall(id)
          if (
            !cs ||
            cs.priority !== 0 ||
            cs.status !== 'new' ||
            one("SELECT id FROM events WHERE caseId=? AND action='response_timeout'", cs.id)
          )
            return null
          event(
            cs.id,
            now,
            'response_timeout',
            'Không có phản hồi trên màn hình sau cảnh báo khẩn. Kiểm tra liên lạc ngay, chưa rõ nguyên nhân.',
          )
          enqueueOutbox(now, 'urgent.dropped_45s', cs.id, {
            callId: id,
            scenario: 'response_timeout',
          })
          flushOutbox(db, now)
          return { caseId: cs.id, priority: 0 }
        }
        if (call.phase !== 'follow') return null
        const issue = 'Mất phản hồi khi hỏi thêm triệu chứng'
        const caseId = open(
          call.person,
          id,
          now,
          issue,
          call.turns.at(-2).text,
          1,
          'Bản thử chưa nhận được câu trả lời sau 45 giây. Cần bác sĩ kiểm tra lại liên lạc. ' +
            contextDetail(call),
          false,
        )
        event(caseId, now, 'response_timeout', issue)
        call.turns.push(
          msg(
            'bot',
            'Bản thử chưa nhận được câu trả lời. Đã mở ca để người trực kiểm tra lại liên lạc.',
          ),
        )
        run("UPDATE calls SET phase='case',turns=? WHERE id=?", JSON.stringify(call.turns), id)
        flushOutbox(db, now)
        settle(call.person, now, 'cuộc gọi #' + id)
        return { caseId, priority: 1 }
      }),
    caseOfCall,
    signal: (id, data) =>
      tx(() => {
        const now = clock()
        const out = monitor.signal(id, data, now)
        flushOutbox(db, now)
        return out
      }),
    holdTurn: (id, text) => tx(() => monitor.holdTurn(id, text, clock())),
    isAsking: (id) => monitor.watchOf(id)?.status === 'asking',
    take: (id, actor) => tx(() => take(id, clock(), actor)),
    // Bác sĩ báo đã thấy cảnh báo. Đồng hồ chuyển dự phòng vẫn chạy tới khi có người tiếp nhận.
    acknowledge: (id, actor = demoDoctor) =>
      tx(() => {
        const c = getCase(id)
        expect(c, 'Không tìm thấy ca.', 404)
        expect(c.status === 'new', 'Ca đã được tiếp nhận hoặc đã đóng.', 409)
        const now = clock()
        event(id, now, 'ack', actor.sub + ' đã xem cảnh báo, chưa tiếp nhận')
        audit(now, actor.sub, actor.role, 'cases:write', 'ack_case', `CA-${id}`, 'Đã xem cảnh báo')
        return { id, at: now }
      }),
    // Kết luận của nhân viên y tế lưu riêng, không ghi đè gợi ý của máy và không đổi đơn thuốc.
    medicationAct: (id, data = {}, actor = demoDoctor) =>
      tx(() => {
        const now = clock()
        const out = medicines.act(id, data, now, actor)
        audit(now, actor.sub, actor.role, 'cases:write', 'medication_' + data.action, `TH-${id}`, 'Đối chiếu thuốc') // prettier-ignore
        if (out.caseId)
          event(out.caseId, now, 'note', `${actor.sub} cập nhật việc đối chiếu thuốc TH-${id}`)
        return out
      }),
    decideRiskTask: (id, decision, actor = demoDoctor) =>
      tx(() => {
        expect(['accept', 'dismiss'].includes(decision), 'Chọn duyệt hoặc bỏ qua đề xuất.')
        const now = clock()
        const task = risks.decide(id, decision, now, actor)
        expect(task, 'Đề xuất đã được xử lý hoặc không còn cần nữa.', 409)
        audit(now, actor.sub, actor.role, 'cases:write', 'risk_task', `RT-${id}`, task.status)
        return { id, status: task.status, due: task.due }
      }),
    // Lưu một bản tổng hợp mới. Nội dung không đổi thì dùng lại bản gần nhất.
    saveReport: (person, draft, actor = demoDoctor) =>
      tx(() => {
        const last = one(
          'SELECT * FROM patient_reports WHERE person=? ORDER BY id DESC LIMIT 1',
          person,
        )
        if (last?.sign === draft.sign) return { id: last.id, fresh: false }
        const now = clock()
        const data = { ...draft.data, edits: {} }
        // Nhận định có đúng những nguồn cũ thì giữ quyết định bác sĩ đã đưa ra, không bắt sửa lại.
        const before = last ? JSON.parse(last.data) : null
        for (const item of data.items) {
          const old = before?.edits?.[item.id]
          if (old && before.items.find((x) => x.id === item.id)?.sign === item.sign)
            data.edits[item.id] = { ...old, carried: true }
        }
        const kept = Object.keys(data.edits).length > 0
        if (kept) data.summary = composeTemplate(data)
        // Bản nháp trong ngày chưa ai đụng tới thì cập nhật tại chỗ, lịch sử chỉ giữ bản có ý nghĩa.
        // Tăng số phiên bản để màn hình cũ không xác nhận nhầm nội dung chưa xem.
        if (last?.status === 'draft' && startOfDay(last.at) === startOfDay(now)) {
          data.revision = (before.revision || 0) + 1
          run(
            'UPDATE patient_reports SET at=?,sign=?,mode=?,data=? WHERE id=?',
            now,
            draft.sign,
            kept ? 'template' : draft.mode,
            JSON.stringify(data),
            last.id,
          )
          return { id: last.id, fresh: true }
        }
        const saved = run(
          'INSERT INTO patient_reports(person,at,sign,mode,data,status) VALUES(?,?,?,?,?,?)',
          person,
          now,
          draft.sign,
          kept ? 'template' : draft.mode,
          JSON.stringify(data),
          'draft',
        )
        const id = Number(saved)
        audit(
          now,
          actor.sub,
          actor.role,
          'records:clinical',
          'report_create',
          profile(person).pseudoId,
          `Bản #${id}`,
        )
        return { id, fresh: true }
      }),
    // Bác sĩ xác nhận cả bản, hoặc sửa, bỏ, khôi phục từng nhận định. Lần nào cũng giữ chữ cũ.
    reviewReport: (person, input = {}, actor = demoDoctor) =>
      tx(() => {
        const { action, item } = input
        const clean = (x) => (typeof x === 'string' ? x.trim() : '')
        const text = clean(input.text)
        const note = clean(input.note)
        expect(['confirm', 'edit', 'drop', 'restore'].includes(action), 'Chọn thao tác hợp lệ.')
        expect(text.length <= 1200 && note.length <= 500, 'Nội dung quá dài.')
        const row = one(
          'SELECT * FROM patient_reports WHERE id=? AND person=?',
          Number(input.id) || 0,
          person,
        )
        expect(row, 'Không tìm thấy báo cáo của hồ sơ này.', 404)
        const newest = one('SELECT max(id) AS id FROM patient_reports WHERE person=?', person).id
        expect(newest === row.id, 'Đã có bản tổng hợp mới hơn. Tải lại để xem.', 409)
        const data = JSON.parse(row.data)
        expect(
          (data.revision || 0) === Number(input.revision || 0),
          'Bác sĩ khác vừa cập nhật báo cáo này. Tải lại để xem.',
          409,
        )
        const now = clock()
        const log = (what, was, is) =>
          run(
            'INSERT INTO report_log(report,person,at,actor,action,item,old_text,new_text,note) VALUES(?,?,?,?,?,?,?,?,?)',
            row.id,
            person,
            now,
            actor.sub,
            action,
            what,
            was,
            is,
            note || null,
          )
        if (action === 'confirm') {
          expect(row.status !== 'confirmed', 'Báo cáo này đã được xác nhận.', 409)
          log(null, null, null)
        } else {
          const own = data.items.find((x) => x.id === item)
          expect(
            own || (item === 'summary' && action !== 'drop'),
            'Không tìm thấy nhận định cần sửa.',
          )
          expect(action !== 'edit' || text.length >= 5, 'Nhập nội dung từ 5 ký tự.')
          expect(action !== 'drop' || note.length >= 5, 'Ghi lý do bỏ nhận định, từ 5 ký tự.')
          const old = data.edits[item]
          expect(action !== 'restore' || old, 'Nhận định này chưa được chỉnh sửa.')
          const origin = own ? own.text : data.summary.map((p) => p.text || p).join('')
          log(
            item,
            old ? (old.dropped ? '(đã bỏ)' : old.text) : origin,
            action === 'edit' ? text : action === 'drop' ? '(đã bỏ)' : origin,
          )
          delete data.edits[item]
          if (action !== 'restore')
            data.edits[item] = {
              ...(action === 'drop' ? { dropped: true } : { text }),
              note,
              actor: actor.sub,
              at: now,
            }
          // Đoạn tổng hợp không được nhắc lại điều bác sĩ vừa sửa hoặc bỏ.
          if (own) data.summary = composeTemplate(data)
        }
        data.revision = (data.revision || 0) + 1
        const confirmed = action === 'confirm'
        run(
          'UPDATE patient_reports SET data=?,mode=?,status=?,actor=?,reviewed=?,note=? WHERE id=?',
          JSON.stringify(data),
          confirmed || item === 'summary' ? row.mode : 'template',
          confirmed ? 'confirmed' : 'edited',
          actor.sub,
          now,
          note || (confirmed ? null : row.note),
          row.id,
        )
        // Nhật ký kiểm toán chỉ ghi mã, không ghi nội dung sức khỏe.
        audit(
          now,
          actor.sub,
          actor.role,
          'clinical:review',
          'report_' + action,
          profile(person).pseudoId,
          `Bản #${row.id}`,
        )
        return { id: row.id, status: confirmed ? 'confirmed' : 'edited', revision: data.revision }
      }),
    // Bản chụp đầu ngày, mỗi ngày một bản dù nhiều máy chủ cùng ghi.
    saveBriefing: (briefing) =>
      tx(() => {
        run(
          'INSERT INTO daily_briefings(day,at,data) VALUES(?,?,?) ON CONFLICT(day) DO NOTHING',
          briefing.day,
          briefing.at,
          JSON.stringify(briefing),
        )
        return { day: briefing.day }
      }),
    // Bác sĩ sửa điều AI ghi nhớ. Mọi thay đổi giữ lại bản cũ trong nhật ký.
    editMemory: (person, data = {}, actor = demoDoctor) =>
      tx(() => {
        const p = profile(person)
        expect(p, 'Không tìm thấy hồ sơ.', 404)
        const { action, kind, status } = data
        const text = typeof data.text === 'string' ? data.text.trim() : ''
        expect(['add', 'edit', 'remove', 'address'].includes(action), 'Chọn thao tác hợp lệ.')
        expect(text.length <= 200, 'Nội dung tối đa 200 ký tự.')
        if (action === 'add')
          expect(
            ['symptom', 'instruction', 'note'].includes(kind) && text.length >= 3,
            'Chọn loại và nhập nội dung từ 3 ký tự.',
          )
        if (action === 'address') expect(ADDRESSES.includes(text), 'Chọn cách xưng hô.')
        if (action === 'edit') {
          expect(status === undefined || MEMORY_STATUS.includes(status), 'Tình trạng không hợp lệ.')
          expect(text.length >= 2 || (status && !text), 'Nhập nội dung cần sửa.')
        }
        const now = clock()
        const id = memory.edit(person, { ...data, text }, now, actor.sub)
        expect(id, 'Điều này đã thay đổi hoặc không thuộc hồ sơ. Tải lại để xem bản mới.', 409)
        // Nhật ký kiểm toán chỉ ghi mã, không ghi nội dung sức khỏe.
        audit(
          now,
          actor.sub,
          actor.role,
          'cases:write',
          'memory_' + action,
          p.pseudoId,
          'Trí nhớ AI #' + id,
        )
        return { id }
      }),
    addCaseNote: (id, note, actor, work) =>
      tx(() => {
        expect(getCase(id)?.status === 'taken', 'Chỉ ghi hỗ trợ cho ca đang xử lý.', 409)
        expect(
          typeof note === 'string' && note.trim().length > 0 && note.length <= 500,
          'Nhập ghi chú từ 1 đến 500 ký tự.',
        )
        const now = clock()
        recordWork({ all, expect, event, id, now, work })
        const label = work
          ? {
              assign: 'Phân công',
              refer: 'Chuyển bác sĩ',
              review_due: 'Hẹn theo dõi',
              result: 'Kết quả',
            }[work.kind] + ' · '
          : ''
        event(id, now, 'support', actor.sub + ' · ' + label + note.trim())
        audit(
          now,
          actor.sub,
          actor.role,
          'cases:write',
          'support_note',
          `CA-${id}`,
          'Ghi nhận hỗ trợ',
        )
        return { id, at: now }
      }),
    // Bác sĩ kiểm định nhận định của AI: đồng ý, hoặc điều chỉnh kèm nhận định của mình.
    reviewAi: (id, { verdict, note = '', sign } = {}, actor = demoDoctor) =>
      tx(() => {
        const c = getCase(id)
        expect(c, 'Không tìm thấy ca.', 404)
        expect(c.status !== 'closed', 'Ca đã đóng, không thể kiểm định.', 409)
        expect(['agree', 'adjust'].includes(verdict), 'Chọn đồng ý hoặc điều chỉnh nhận định.')
        expect(typeof sign === 'string' && sign.trim(), 'Thiếu nhận định cần kiểm định.')
        expect(typeof note === 'string' && note.length <= 500, 'Ghi chú tối đa 500 ký tự.')
        const own = note.trim()
        expect(
          verdict === 'agree' || own.length >= 8,
          'Ghi nhận định của bác sĩ (ít nhất 8 ký tự) khi điều chỉnh.',
        )
        const now = clock()
        event(
          id,
          now,
          'ai_review',
          verdict === 'agree'
            ? `${actor.sub} đồng ý với nhận định của AI: ${sign}${own ? ' · ' + own : ''}`
            : `${actor.sub} điều chỉnh: ${own} · AI ghi: ${sign}`,
        )
        audit(
          now,
          actor.sub,
          actor.role,
          'clinical:review',
          'ai_review',
          `CA-${id}`,
          verdict === 'agree' ? 'Đồng ý với nhận định của AI' : 'Điều chỉnh nhận định của AI',
        )
        return { id, verdict, at: now }
      }),
    dispatch115: (id, { note = '', notifyRelative = true } = {}, actor = demoDoctor) =>
      tx(() => {
        const c = getCase(id)
        expect(c, 'Không tìm thấy ca.', 404)
        expect(c.status !== 'closed', 'Ca đã đóng, không thể điều phối cấp cứu.', 409)
        const p = profile(c.person)
        const now = clock()
        if (c.status === 'new') take(id, now, actor)
        const dispatchCode = 'CC115-' + String(id).padStart(4, '0')
        const extra =
          typeof note === 'string' && note.trim() ? ' · ' + note.trim().slice(0, 240) : ''
        const addr = p?.address || 'Địa chỉ theo hồ sơ D1'
        const msg = `${actor.sub} kích hoạt điều phối xe cấp cứu 115 (${dispatchCode} · mô phỏng) tới ${addr}${extra}`
        event(id, now, 'dispatch_115', msg)
        run(
          'INSERT INTO notifications(at,caseId,channel,recipient,message,consentChecked) VALUES(?,?,?,?,?,1)',
          now,
          id,
          'Cấp cứu 115 (mô phỏng)',
          'Trung tâm cấp cứu 115',
          `Điều phối xe cấp cứu tới ${addr} cho ${p?.name || 'người bệnh'} (${c.issue}).`,
        )
        let relativeNotified = false
        if (notifyRelative && p?.relative && p?.relativeName) {
          relativeNotified = true
          run(
            'INSERT INTO notifications(at,caseId,channel,recipient,message,consentChecked) VALUES(?,?,?,?,?,1)',
            now,
            id,
            'SMS / Gọi người thân (S6)',
            p.relativeName,
            `Phòng khám đã kích hoạt điều phối cấp cứu 115 (${dispatchCode}) cho bác ${p.name}. Vui lòng giữ liên lạc.`,
          )
        }
        enqueueOutbox(now, 'emergency.dispatch_115', id, {
          caseId: id,
          dispatchCode,
          pseudoId: p?.pseudoId,
          relativeNotified,
          simulated: true,
        })
        audit(
          now,
          actor.sub,
          actor.role,
          'cases:write',
          'dispatch_115',
          `CA-${id}`,
          `Điều phối xe cấp cứu 115 (mô phỏng · ${dispatchCode})`,
        )
        return {
          ok: true,
          caseId: id,
          dispatchCode,
          at: now,
          address: addr,
          relativeNotified,
        }
      }),
    requestStaffSupport: ({ addCount = 1, reason = '' } = {}, actor = demoAdmin) =>
      tx(() => {
        // Số 0 nghĩa là đưa ca trực về định biên chuẩn.
        const asked = Math.trunc(Number(addCount))
        const delta = Number.isFinite(asked) ? Math.max(0, Math.min(4, asked)) : 1
        const now = clock()
        const curRow = one("SELECT value FROM clinical_config WHERE key='extraStaffOnDuty'")
        const currentExtra = Number(curRow?.value) || 0
        const nextExtra = delta === 0 ? 0 : Math.min(6, currentExtra + delta)
        const upsertCfg = db.prepare(
          'INSERT INTO clinical_config(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',
        )
        upsertCfg.run('extraStaffOnDuty', String(nextExtra))
        upsertCfg.run('lastStaffBoostAt', String(now))
        upsertCfg.run('lastStaffBoostBy', actor.sub)
        const backupDoctor =
          one("SELECT value FROM clinical_config WHERE key='backupDoctor'")?.value ||
          'Bác sĩ dự phòng'
        const primaryDoctor =
          one("SELECT value FROM clinical_config WHERE key='primaryDoctor'")?.value ||
          'Bác sĩ trực chính'
        const capacity = 5 + nextExtra * 4
        const cleanReason =
          typeof reason === 'string' && reason.trim()
            ? reason.trim().slice(0, 240)
            : 'Lượng bệnh nhân liên hệ và ca chờ tiếp nhận vượt ngưỡng công suất ca trực.'
        const message =
          delta === 0
            ? `${actor.sub} đã đưa ca trực về định biên chuẩn (1 bác sĩ trực · ngưỡng 5 ca).`
            : `${actor.sub} báo quá tải hệ thống — đề nghị tăng cường +${delta} bác sĩ, báo tới ${backupDoctor} và ${primaryDoctor}. Tổng tăng cường: +${nextExtra} bác sĩ · Công suất nâng lên ${capacity} ca. Lý do: ${cleanReason}`
        run(
          'INSERT INTO notifications(at,caseId,channel,recipient,message,consentChecked) VALUES(?,NULL,?,?,?,1)',
          now,
          'Điều phối nhân sự (Quá tải)',
          `${backupDoctor} · ${primaryDoctor}`,
          message,
        )
        enqueueOutbox(now, 'ops.staff_boost', null, {
          actor: actor.sub,
          addCount: delta,
          extraStaffOnDuty: nextExtra,
          capacity,
          reason: cleanReason,
        })
        audit(
          now,
          actor.sub,
          actor.role,
          'system:manage',
          'staff_boost',
          `extraStaff=${nextExtra}`,
          message,
        )
        return {
          ok: true,
          extraStaffOnDuty: nextExtra,
          totalStaff: 1 + nextExtra,
          capacity,
          notified: `${backupDoctor} và ${primaryDoctor}`,
          at: now,
        }
      }),
    close: (id, note, actor = demoDoctor) =>
      tx(() => {
        expect(
          typeof note === 'string' && note.trim().length >= 8 && note.length <= 500,
          'Vui lòng ghi lý do cụ thể (8–500 ký tự).',
        )
        const now = clock()
        close(id, now, 'manual', actor.sub + ' đóng ca • ' + note.trim(), actor)
        settle(
          getCase(id).person,
          now,
          (actor.role === 'nurse' ? 'điều dưỡng' : 'bác sĩ') + ' đóng ' + caseCode(id),
        )
      }),
    end: (id) =>
      tx(() => {
        const call = getCall(id)
        expect(active.includes(call.phase), 'Cuộc gọi đã kết thúc.', 409)
        run("UPDATE calls SET phase='ended' WHERE id=?", id)
        monitor.hungUp(call, clock())
        flushOutbox(db, clock())
        settle(getCall(id).person, clock(), 'cuộc gọi #' + id)
        return getCall(id)
      }),
  }
}
