import { DatabaseSync } from 'node:sqlite'
import { dirname, join } from 'node:path'
import { PROFILES_60 } from '../datasets/profiles-60.js'
import { dialogueBranch } from './assistant.js'
import { greeting, question, step, normalize } from './dialogue.js'
import { analyzeReadings, parseBloodPressure } from './cusum.js'
import { createAudioVault, synthesizeDemoWav } from './security/audio-vault.js'
import { DEFAULT_PROTOCOLS, DEFAULT_ROSTER } from './clinical/governance.js'

export const people = PROFILES_60
export const active = ['verify', 'ask', 'clarify', 'count', 'callback', 'follow']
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
  ['Quên uống thuốc', 'Hôm qua bác quên uống thuốc, nhờ cô điều dưỡng gọi lại nhé.', 1],
  ['Hỗ trợ tái khám', 'Bác muốn đổi lịch tái khám sang thứ sáu tuần sau.', 2],
  ['Nhắc lịch hẹn', 'Bác không nhớ ngày nào đến phòng khám nữa cháu ạ.', 2],
  ['Đề nghị gọi lại', 'Chiều bác mới về, cháu nhờ điều dưỡng gọi lại cho bác nhé.', 2],
]

export function connect(path) {
  const db = new DatabaseSync(path)
  db.exec('PRAGMA busy_timeout=3000; PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;')
  return db
}

// S4 leo thang sau 45 giây + N1 quét bảng outbox mỗi giây thay cho NATS (Mục 5.3).
export function escalate(db, now = Date.now()) {
  const overdue = db
    .prepare(
      `SELECT id,person FROM cases
       WHERE priority=0 AND status='new' AND created<=?
       AND NOT EXISTS (SELECT 1 FROM events e WHERE e.caseId=cases.id AND e.action='backup')
       LIMIT 100`,
    )
    .all(now - 45000)

  if (overdue.length) {
    const insEvent = db.prepare(
      "INSERT OR IGNORE INTO events(caseId,at,action,note) VALUES(?,?,'backup','Báo người trực dự phòng và trạm y tế (mô phỏng)')",
    )
    const hasOutbox = db
      .prepare("SELECT count(*) n FROM sqlite_master WHERE type='table' AND name='outbox'")
      .get().n
    const insOutbox = hasOutbox
      ? db.prepare(
          "INSERT INTO outbox(at,topic,refId,payload,status) VALUES(?,'urgent.backup',?,?,'pending')",
        )
      : null
    for (const row of overdue) {
      insEvent.run(row.id, now)
      if (insOutbox) {
        insOutbox.run(now, row.id, JSON.stringify({ caseId: row.id, person: row.person }))
      }
    }
  }
  flushOutbox(db, now)
}

export function flushOutbox(db, now = Date.now()) {
  const exists = db
    .prepare("SELECT count(*) n FROM sqlite_master WHERE type='table' AND name='outbox'")
    .get().n
  if (!exists) return 0
  const pending = db
    .prepare("SELECT * FROM outbox WHERE status='pending' ORDER BY id LIMIT 100")
    .all()
  if (!pending.length) return 0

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
        data.primaryNurse || DEFAULT_ROSTER.primaryNurse,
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
          `Báo khẩn đã kiểm quyền đồng ý: Người thân cần hỗ trợ y tế, gọi 115 hoặc ${DEFAULT_ROSTER.hospitalHotline}.`,
        )
      }
    } else if (job.topic === 'urgent.backup') {
      notify.run(
        now,
        'Dự phòng 45s & Trạm Y tế',
        `${DEFAULT_ROSTER.backupNurse} · ${DEFAULT_ROSTER.healthStation}`,
        job.refId,
        null,
        1,
        `Quá 45 giây chưa nhận CA-${String(job.refId).padStart(4, '0')}: chuyển tiếp người trực dự phòng và trạm y tế.`,
      )
    } else if (job.topic === 's1.sms_reminder') {
      notify.run(
        now,
        'SMS Voice Brandname',
        data.pseudoId || `NB-${String(data.person).padStart(4, '0')}`,
        null,
        job.refId,
        1,
        `[${DEFAULT_ROSTER.voiceBrandname}] Phòng khám gọi hỏi thăm bác chưa được, hệ thống sẽ gọi lại sau 60 phút.`,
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
        DEFAULT_ROSTER.primaryNurse,
        job.refId,
        null,
        1,
        `Cảnh báo từ thiết bị đo tại nhà (${data.source}): ${data.issue} · ${data.reading}.`,
      )
    } else if (job.topic === 'urgent.callback_2m') {
      notify.run(
        now,
        'Lịch gọi lại 2 phút (S4)',
        DEFAULT_ROSTER.primaryNurse,
        job.refId,
        data.callId || null,
        1,
        `Có người bên cạnh đang gọi 115 cho CA-${String(job.refId).padStart(4, '0')}: đã nhường đường dây, người trực gọi lại sau 2 phút.`,
      )
    } else if (job.topic === 'urgent.dropped_45s') {
      notify.run(
        now,
        'Rớt máy khẩn 45s (S4)',
        DEFAULT_ROSTER.primaryNurse,
        job.refId,
        data.callId || null,
        1,
        `Rớt máy khi đang khẩn CA-${String(job.refId).padStart(4, '0')}: yêu cầu người trực gọi lại trong 45 giây không chờ người bệnh gọi.`,
      )
    } else if (job.topic === 'urgent.alone_bridge') {
      notify.run(
        now,
        'Nối dây trực & 115 (S4)',
        `${DEFAULT_ROSTER.primaryNurse} · ${DEFAULT_ROSTER.healthStation}`,
        job.refId,
        data.callId || null,
        1,
        `Người bệnh ở một mình CA-${String(job.refId).padStart(4, '0')}: giữ máy nối điều dưỡng trực gọi 115 và báo trạm y tế gần nhất.`,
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

export function createStore(path = ':memory:', seed = true, clock = Date.now) {
  const db = connect(path)
  const audioDir = path === ':memory:' ? null : join(dirname(path), 'd3-audio')
  const audioVault = createAudioVault(audioDir)

  db.exec(`CREATE TABLE IF NOT EXISTS calls(
    id INTEGER PRIMARY KEY, person INTEGER NOT NULL, created INTEGER NOT NULL, phase TEXT NOT NULL,
    failures INTEGER DEFAULT 0, turns TEXT NOT NULL, parent INTEGER REFERENCES cases(id));
    CREATE TABLE IF NOT EXISTS cases(
    id INTEGER PRIMARY KEY, person INTEGER NOT NULL, callId INTEGER UNIQUE REFERENCES calls(id),
    issue TEXT, priority INTEGER, detail TEXT, quote TEXT, created INTEGER, deadline INTEGER,
    status TEXT DEFAULT 'new', taken INTEGER, closed INTEGER);
    CREATE TABLE IF NOT EXISTS events(
    id INTEGER PRIMARY KEY,caseId INTEGER REFERENCES cases(id),at INTEGER,action TEXT,note TEXT);
    CREATE UNIQUE INDEX IF NOT EXISTS once_backup ON events(caseId) WHERE action='backup';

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
    CREATE INDEX IF NOT EXISTS callback_index ON calls(parent,phase);
    CREATE INDEX IF NOT EXISTS event_log ON events(caseId,id DESC);
    CREATE TABLE IF NOT EXISTS changes(id INTEGER PRIMARY KEY,v INTEGER NOT NULL);
    INSERT OR IGNORE INTO changes VALUES(1,0);
    CREATE TRIGGER IF NOT EXISTS new_call AFTER INSERT ON calls BEGIN UPDATE changes SET v=v+1 WHERE id=1; END;
    CREATE TRIGGER IF NOT EXISTS change_call AFTER UPDATE ON calls BEGIN UPDATE changes SET v=v+1 WHERE id=1; END;
    CREATE TRIGGER IF NOT EXISTS new_event AFTER INSERT ON events BEGIN UPDATE changes SET v=v+1 WHERE id=1; END;
    CREATE TRIGGER IF NOT EXISTS new_reading AFTER INSERT ON readings BEGIN UPDATE changes SET v=v+1 WHERE id=1; END;
    CREATE TRIGGER IF NOT EXISTS change_key AFTER UPDATE ON d3_keys BEGIN UPDATE changes SET v=v+1 WHERE id=1; END;
    CREATE TRIGGER IF NOT EXISTS change_proto AFTER UPDATE ON clinical_protocols BEGIN UPDATE changes SET v=v+1 WHERE id=1; END;
    CREATE TRIGGER IF NOT EXISTS change_cfg AFTER INSERT ON clinical_config BEGIN UPDATE changes SET v=v+1 WHERE id=1; END;
    CREATE TRIGGER IF NOT EXISTS new_vnpt_log AFTER INSERT ON vnpt_logs BEGIN UPDATE changes SET v=v+1 WHERE id=1; END;
    `)
  ensureColumns(db)

  const rosterToLoad = PROFILES_60
  const upsertPerson = db.prepare(
    `INSERT INTO people(
      id,name,year,sex,med,daily,days,relative,lookup,pseudoId,condition,protocol,
      dispensed,elapsedDays,relativeName,phone,relPhone,address,region,mode,followTier
    ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET
      pseudoId=excluded.pseudoId,condition=excluded.condition,protocol=excluded.protocol,
      dispensed=excluded.dispensed,elapsedDays=excluded.elapsedDays,relativeName=excluded.relativeName,
      phone=excluded.phone,relPhone=excluded.relPhone,address=excluded.address,
      region=excluded.region,mode=excluded.mode,followTier=excluded.followTier`,
  )
  const upsertD1 = db.prepare(
    `INSERT INTO d1_identity(id,pseudoId,name,phone,address,relative,relativeName,relPhone,consentAudio)
     VALUES(?,?,?,?,?,?,?,?,1)
     ON CONFLICT(id) DO UPDATE SET
       pseudoId=excluded.pseudoId,phone=excluded.phone,address=excluded.address,
       relativeName=excluded.relativeName,relPhone=excluded.relPhone`,
  )
  const upsertD2 = db.prepare(
    `INSERT INTO d2_clinical(pseudoId,year,sex,condition,protocol,med,daily,days,dispensed,elapsedDays,region,mode,followTier)
     VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)
     ON CONFLICT(pseudoId) DO UPDATE SET
       condition=excluded.condition,protocol=excluded.protocol,
       dispensed=excluded.dispensed,elapsedDays=excluded.elapsedDays,
       mode=excluded.mode,followTier=excluded.followTier`,
  )

  db.exec('BEGIN IMMEDIATE')
  try {
    for (const p of rosterToLoad) {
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

  const enqueueOutbox = (at, topic, refId, payload) =>
    run(
      "INSERT INTO outbox(at,topic,refId,payload,status) VALUES(?,?,?,?, 'pending')",
      at,
      topic,
      refId,
      JSON.stringify(payload),
    )

  function sealTurnClip(personRow, callId, caseId, turnIndex, quoteText, now, wavBuf = null) {
    const clipId = `clip-${callId}-${turnIndex}`
    if (one('SELECT 1 FROM d3_clips WHERE clipId=?', clipId)) return clipId
    const buf = wavBuf || synthesizeDemoWav(quoteText, 900)
    const meta = audioVault.seal(clipId, buf, now)
    const pseudoId = personRow?.pseudoId || `PS-${String(personRow?.id || 0).padStart(6, '0')}`
    run(
      `INSERT INTO d3_clips(clipId,pseudoId,callId,caseId,turnIndex,algorithm,sizeBytes,encryptedBytes,createdAt,expiresAt)
       VALUES(?,?,?,?,?,?,?,?,?,?)`,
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
  const event = (id, at, action, note) =>
    run('INSERT INTO events(caseId,at,action,note) VALUES(?,?,?,?)', id, at, action, note)
  const insertCall = (person, at, phase, turns, parent = null) =>
    run(
      'INSERT INTO calls(person,created,phase,turns,parent) VALUES(?,?,?,?,?)',
      person,
      at,
      phase,
      JSON.stringify(turns),
      parent,
    )

  function open(person, callId, now, issue, quote, priority, detail = '', recordClip = true) {
    const p = profile(person)
    const id = run(
      `INSERT INTO cases(person,callId,created,deadline,issue,quote,priority,detail) VALUES(?,?,?,?,?,?,?,?)`,
      person,
      callId,
      now,
      now + [90000, 120 * minute, 24 * 60 * minute][priority],
      issue,
      quote,
      priority,
      detail,
    )
    event(id, now, 'open', 'Mở ca từ cuộc gọi #' + callId)
    if (recordClip && p) {
      sealTurnClip(p, callId, id, 2, quote, now)
    }
    if (priority === 0) {
      event(id, now, 'alert', 'Báo người trực (mô phỏng)')
      if (p?.relative) event(id, now, 'relative', 'Báo người thân đã đăng ký (mô phỏng)')
      enqueueOutbox(now, 'case.urgent', id, {
        callId,
        issue,
        consentRelative: Boolean(p?.relative),
        relativeName: p?.relativeName || '',
      })
    } else {
      enqueueOutbox(now, 'case.opened', id, { callId, issue, priority })
    }
    return id
  }

  function take(id, now) {
    expect(getCase(id)?.status === 'new', 'Ca này đã được nhận hoặc không tồn tại.', 409)
    run("UPDATE cases SET status='taken',taken=? WHERE id=?", now, id)
    event(id, now, 'take', 'Điều dưỡng Minh Anh tiếp nhận')
    audit(
      now,
      'ĐD. Minh Anh',
      'nurse',
      'cases:write',
      'take_case',
      `CA-${id}`,
      'Tiếp nhận xử lý ca',
    )
  }

  function close(id, now, action, note) {
    expect(getCase(id)?.status === 'taken', 'Ca chưa được nhận hoặc đã đóng.', 409)
    run("UPDATE cases SET status='closed',closed=? WHERE id=?", now, id)
    event(id, now, action, note)
    run(
      "UPDATE calls SET phase='ended' WHERE parent=? AND phase IN ('verify','callback','clarify')",
      id,
    )
    audit(now, 'ĐD. Minh Anh', 'nurse', 'cases:write', 'close_case', `CA-${id}`, note)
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
        // Nếu CSDL cũ chưa có đoạn ghi âm mẫu trong kho D3 thì khởi tạo cho 8 ca mở gần nhất
        if (!one('SELECT count(*) n FROM d3_clips').n) {
          const recentCases = all(
            "SELECT * FROM cases WHERE status!='closed' ORDER BY id DESC LIMIT 8",
          )
          for (const cs of recentCases) {
            const p = profile(cs.person)
            if (p) sealTurnClip(p, cs.callId, cs.id, 2, cs.quote, cs.created)
          }
        }
        return
      }
      // Dữ liệu diễn thử trong 7 khoảng 24 giờ gần nhất (giữ nguyên 92 cuộc gọi lịch sử trên 12 hồ sơ đầu).
      const sample = (person, at, row, withClip = false) => {
        const [issue, quote, priority] = row
        const callId = insertCall(person, at, 'case', [
          msg('bot', question),
          msg('user', quote),
          msg('bot', 'Cháu đã ghi nhận để điều dưỡng kiểm tra.'),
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
    })

  function protocolLimits(protocolCode) {
    const row = one('SELECT * FROM clinical_protocols WHERE code=?', protocolCode || 'THA-v2.1')
    if (!row) return {}
    return {
      safeSys: [row.safeSysMin, row.safeSysMax],
      alertSys: [row.alertSysMin, row.alertSysMax],
      urgentSys: [row.urgentSysMin, row.urgentSysMax],
    }
  }

  function start(person, parent = null) {
    return tx(() => {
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
      expect(Number.isInteger(person) && !!p)
      const now = clock()
      const id = insertCall(person, now, 'verify', [msg('bot', greeting)], parent)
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

  function respond(id, text, version, signal = null, decision = null) {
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

      let readingStatus = null
      if (c.phase !== 'verify') {
        const bp = parseBloodPressure(text)
        if (bp) {
          run(
            "INSERT INTO readings(person,at,sys,dia,callId,source) VALUES(?,?,?,?,?,'call')",
            c.person,
            now,
            bp.sys,
            bp.dia,
            id,
          )
          const series = all(
            'SELECT at,sys,dia FROM readings WHERE person=? ORDER BY at,id',
            c.person,
          )
          readingStatus = analyzeReadings(series, protocolLimits(p.protocol))
        }
      }

      const base = step(c, p, text, signal, readingStatus),
        next = dialogueBranch(c, p, text, base, decision)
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
      const verifying = c.phase === 'verify' && next.phase !== 'case'
      const userTurnIndex = c.turns.length + 1
      c.turns.push(
        { ...msg('user', verifying ? '[Đã ẩn câu trả lời xác minh]' : text), signal },
        { ...msg('bot', next.reply), decision },
      )
      run(
        'UPDATE calls SET phase=?, failures=?,turns=? WHERE id=?',
        next.phase,
        next.failures ?? c.failures,
        JSON.stringify(c.turns),
        id,
      )
      let caseId = c.parent
      if (next.phase === 'case') {
        caseId = open(c.person, id, now, next.issue, text, next.priority, next.detail, false)
        sealTurnClip(p, id, caseId, userTurnIndex, text, now)
      }
      if (next.phase === 'confirmed')
        close(c.parent, now, 'confirm', 'Người bệnh xác nhận đã được hỗ trợ trong cuộc gọi #' + id)
      if (c.parent && ['failed', 'pending', 'case'].includes(next.phase))
        event(c.parent, now, 'pending', 'Chưa xác nhận được kết quả. Giữ ca mở.')
      flushOutbox(db, now)
      return { ...getCall(id), caseId }
    })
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

      let note
      let caseId = c.parent
      if (streak === 1) {
        note = watchCase
          ? 'S1 (lần 1 · hồ sơ đang theo dõi sát): Không bắt máy. Bỏ bước chờ dài, hẹn gọi lại sau 30 phút và chuẩn bị báo người thân.'
          : 'S1 (lần 1): Không bắt máy. Hệ thống hẹn tự động gọi lại sau 15 phút.'
      } else if (streak === 2) {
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
      } else if (streak === 3) {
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
        note =
          'S1 (2 ngày liên tiếp không gặp): Đã mở ca ưu tiên để điều dưỡng trực gọi kiểm tra hoặc nhờ trạm y tế địa phương.'
        if (!c.parent) {
          caseId = open(
            c.person,
            id,
            now,
            'Không liên lạc được nhiều lần',
            'Không bắt máy sau chuỗi gọi nhắc S1 (2 ngày liên tiếp)',
            1,
            note,
            false,
          )
        }
      }
      if (c.parent) {
        event(c.parent, now, 'missed', `Gọi lại xác nhận #${id} không bắt máy (lần ${streak}).`)
      }
      c.turns.push(msg('bot', note))
      run("UPDATE calls SET phase='missed',turns=? WHERE id=?", JSON.stringify(c.turns), id)
      flushOutbox(db, now)
      return { ...getCall(id), caseId, streak }
    })
  }

  // Chế độ mở rộng qua cổng G2: nhận số đo từ đồng hồ thông minh hoặc máy đo huyết áp tại nhà.
  function ingestDeviceReading({
    person: personId,
    sys,
    dia,
    pulse = 74,
    weight = 0,
    source = 'bp_monitor',
  }) {
    return tx(() => {
      const p = profile(personId)
      expect(p, 'Không tìm thấy hồ sơ người bệnh.', 404)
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
      const cleanSource = source === 'smartwatch' ? 'smartwatch' : 'bp_monitor'
      const now = clock()
      run("UPDATE people SET mode='extended' WHERE id=?", personId)
      if (p.pseudoId) run("UPDATE d2_clinical SET mode='extended' WHERE pseudoId=?", p.pseudoId)
      run(
        'INSERT INTO readings(person,at,sys,dia,pulse,weight,source) VALUES(?,?,?,?,?,?,?)',
        personId,
        now,
        sys,
        dia,
        Number(pulse) || 74,
        Number(weight) || 0,
        cleanSource,
      )
      const series = all('SELECT at,sys,dia FROM readings WHERE person=? ORDER BY at,id', personId)
      const analysis = analyzeReadings(series, protocolLimits(p.protocol))
      const sourceLabel = cleanSource === 'smartwatch' ? 'Đồng hồ thông minh' : 'Máy đo tại nhà'
      audit(
        now,
        sourceLabel,
        'device_gateway',
        'device:ingest',
        'ingest_vitals',
        p.pseudoId || `NB-${personId}`,
        `${sys}/${dia} mmHg · mạch ${pulse}`,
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
        const quote = `[${sourceLabel}] Huyết áp ${sys}/${dia} mmHg, mạch ${pulse} lần/phút${weight ? `, cân nặng ${weight} kg` : ''}.`
        const callId = insertCall(personId, now, 'case', [
          msg('bot', `Ghi nhận dữ liệu tự động qua cổng G2 (${sourceLabel}).`),
          msg('user', quote),
          msg('bot', 'Đã chuyển cảnh báo sang hàng đợi điều dưỡng trực.'),
        ])
        caseId = open(
          personId,
          callId,
          now,
          issue,
          quote,
          prio,
          analysis.baseline
            ? `Mốc riêng 21 lần đầu: ${analysis.baseline.sys}/${analysis.baseline.dia} mmHg · CUSUM ${analysis.cusum}/h=${analysis.threshold}`
            : 'Vượt ngưỡng tuyệt đối của phác đồ bác sĩ duyệt.',
          false,
        )
        enqueueOutbox(now, 'device.alert', caseId, {
          source: sourceLabel,
          issue,
          reading: `${sys}/${dia} mmHg`,
        })
        flushOutbox(db, now)
      }
      return { vitals: analysis, caseId }
    })
  }

  function openAudioClip(clipId, actor = 'ĐD. Minh Anh', role = 'nurse') {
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

  function shredAudioKey(clipId, actor = 'BS. Trần Quốc Bảo') {
    return tx(() => {
      const keyRow = one('SELECT * FROM d3_keys WHERE clipId=?', clipId)
      expect(keyRow, 'Không tìm thấy khóa đoạn ghi âm.', 404)
      expect(!keyRow.destroyedAt, 'Khóa của đoạn ghi âm này đã được hủy trước đó.', 409)
      const now = clock()
      run('UPDATE d3_keys SET keyHex=NULL, ivHex=NULL, destroyedAt=? WHERE clipId=?', now, clipId)
      audit(
        now,
        actor,
        'doctor',
        'governance:write',
        'crypto_shred_c3',
        clipId,
        'Hủy khóa AES-256-GCM (OpenBao C3) — vô hiệu hóa vĩnh viễn tệp ghi âm',
      )
      return { clipId, destroyedAt: now }
    })
  }

  function updateGovernance({ protocol, roster }) {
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
        audit(
          now,
          'BS.CKII Trần Quốc Bảo',
          'doctor',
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
          'primaryNurse',
          'backupNurse',
          'healthStation',
          'hospitalHotline',
        ]
        const setCfg = db.prepare('INSERT OR REPLACE INTO clinical_config(key,value) VALUES(?,?)')
        for (const k of allowed) {
          if (typeof roster[k] === 'string' && roster[k].trim()) {
            setCfg.run(k, roster[k].trim().slice(0, 100))
          }
        }
        audit(
          now,
          'ĐD. Minh Anh',
          'nurse',
          'schedule:manage',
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
      const cs = one('SELECT * FROM cases WHERE callId=?', callId)
      expect(cs && cs.priority === 0, 'Chỉ áp dụng cho cuộc gọi đang có ca khẩn cấp.', 409)
      const now = clock()
      let reply, logNote, topic
      switch (scenario) {
        case 'someone_calling_115':
          reply =
            'Dạ, cháu xin kết thúc cuộc gọi ngay để nhường đường dây cho nhà mình gọi 115. Điều dưỡng trực sẽ gọi lại kiểm tra sau 2 phút ạ.'
          logNote =
            'Có người bên cạnh đang gọi 115 · Đã nhường đường dây, hẹn điều dưỡng gọi lại sau 2 phút.'
          topic = 'urgent.callback_2m'
          break
        case 'alone':
          reply =
            'Cháu đang giữ đường dây với bác và nối điều dưỡng trực vào ngay. Người trực sẽ gọi 115 theo địa chỉ của bác và báo người thân gần nhất cùng trạm y tế.'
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
      if (scenario === 'no_answer_45s') {
        run(
          "INSERT OR IGNORE INTO events(caseId,at,action,note) VALUES(?,?,'backup','Báo người trực dự phòng và trạm y tế (mô phỏng)')",
          cs.id,
          now,
        )
      }
      flushOutbox(db, now)
      return { ...getCall(callId), caseId: cs.id, scenario, logNote }
    })
  }

  function applySmartReader(personId, parsed, mode = 'vnpt_sandbox') {
    return tx(() => {
      const p = profile(personId)
      expect(p, 'Không tìm thấy hồ sơ người bệnh.', 404)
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
        'VNPT SmartReader',
        'ocr_prescription',
        refId,
        mode,
        detail,
      )
      audit(
        now,
        'VNPT SmartReader OCR',
        'nurse',
        'records:clinical',
        'vnpt_smartreader_sync',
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
      audit(now, service, 'nurse', 'records:clinical', action, refId, detail)
      return { refId, at: now }
    })
  }

  function readings(personId) {
    return all(
      'SELECT at,sys,dia,pulse,weight,source,callId FROM readings WHERE person=? ORDER BY at,id',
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
    getCase,
    readings,
    start,
    respond,
    noAnswer,
    ingestDeviceReading,
    openAudioClip,
    shredAudioKey,
    updateGovernance,
    applySmartReader,
    recordVnptEvent,
    handleEmergencyContext,
    take: (id) => tx(() => take(id, clock())),
    close: (id, note) =>
      tx(() => {
        expect(
          typeof note === 'string' && note.trim().length >= 8 && note.length <= 500,
          'Vui lòng ghi lý do cụ thể (8–500 ký tự).',
        )
        close(id, clock(), 'manual', 'Minh Anh đóng ca • ' + note.trim())
      }),
    end: (id) =>
      tx(() => {
        expect(active.includes(getCall(id).phase), 'Cuộc gọi đã kết thúc.', 409)
        run("UPDATE calls SET phase='ended' WHERE id=?", id)
      }),
  }
}
