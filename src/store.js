import { DatabaseSync } from 'node:sqlite'
import { dialogueBranch } from './assistant.js'
import { greeting, question, step, normalize } from './dialogue.js'
import { analyzeReadings, parseBloodPressure } from './cusum.js'

const roster = [
  [
    'Nguyễn Thị Lan',
    1954,
    'Nữ',
    'Amlodipin',
    1,
    7,
    true,
    'Tăng huyết áp độ 2',
    30,
    26,
    'Nguyễn Minh Tuấn',
  ],
  [
    'Trần Văn Minh',
    1958,
    'Nam',
    'Losartan',
    1,
    6,
    true,
    'Tăng huyết áp, suy tim nhẹ',
    30,
    22,
    'Trần Thu Trang',
  ],
  ['Lê Thị Hồng', 1951, 'Nữ', 'Metformin', 2, 5, false, 'Đái tháo đường típ 2', 60, 24, ''],
  [
    'Phạm Văn Tư',
    1956,
    'Nam',
    'Amlodipin',
    1,
    7,
    true,
    'Tăng huyết áp, rối loạn mỡ máu',
    30,
    28,
    'Phạm Quốc Bảo',
  ],
  [
    'Hoàng Thị Mai',
    1959,
    'Nữ',
    'Bisoprolol',
    1,
    10,
    true,
    'Suy tim mạn ổn định',
    30,
    16,
    'Hoàng Anh Khoa',
  ],
  [
    'Võ Thanh Sơn',
    1953,
    'Nam',
    'Perindopril',
    1,
    8,
    true,
    'Tăng huyết áp, bệnh mạch vành',
    30,
    20,
    'Võ Ngọc Hân',
  ],
  [
    'Đặng Thị Hoa',
    1950,
    'Nữ',
    'Furosemid',
    1,
    5,
    true,
    'Suy tim, theo dõi phù ngoại biên',
    30,
    27,
    'Đặng Thành Nam',
  ],
  [
    'Bùi Văn Nam',
    1960,
    'Nam',
    'Gliclazid',
    1,
    9,
    true,
    'Đái tháo đường típ 2',
    30,
    18,
    'Bùi Phương Thảo',
  ],
  ['Đỗ Thị Thu', 1957, 'Nữ', 'Valsartan', 1, 7, true, 'Tăng huyết áp', 30, 21, 'Đỗ Quang Huy'],
  [
    'Phan Văn An',
    1955,
    'Nam',
    'Atorvastatin',
    1,
    12,
    true,
    'Rối loạn lipid máu, tăng huyết áp',
    30,
    14,
    'Phan Thanh Tâm',
  ],
  [
    'Ngô Thị Hà',
    1952,
    'Nữ',
    'Amlodipin',
    1,
    6,
    true,
    'Tăng huyết áp, thoái hóa khớp',
    30,
    25,
    'Ngô Minh Đức',
  ],
  [
    'Vũ Quốc Huy',
    1958,
    'Nam',
    'Metformin',
    2,
    7,
    true,
    'Đái tháo đường típ 2, tăng huyết áp',
    60,
    21,
    'Vũ Thu Hà',
  ],
]

export const people = roster.map(
  (
    [name, year, sex, med, daily, days, relative, condition, dispensed, elapsedDays, relativeName],
    i,
  ) => ({
    id: i + 1,
    name,
    year,
    sex,
    med,
    daily,
    days,
    relative,
    condition,
    dispensed,
    elapsedDays,
    relativeName,
  }),
)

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

export function escalate(db, now = Date.now()) {
  db.prepare(
    `INSERT OR IGNORE INTO events(caseId,at,action,note)
    SELECT id,?,'backup','Báo người trực dự phòng và trạm y tế (mô phỏng)'
    FROM cases WHERE priority=0 AND status='new' AND created<=? AND NOT EXISTS (SELECT 1 FROM events e WHERE e.caseId=cases.id AND e.action='backup') LIMIT 100`,
  ).run(now, now - 45000)
}

function ensureColumns(db) {
  const cols = new Set(
    db
      .prepare('PRAGMA table_info(people)')
      .all()
      .map((c) => c.name),
  )
  const alters = [
    ['condition', "TEXT DEFAULT 'Tăng huyết áp'"],
    ['dispensed', 'INTEGER DEFAULT 30'],
    ['elapsedDays', 'INTEGER DEFAULT 20'],
    ['relativeName', "TEXT DEFAULT ''"],
  ]
  for (const [name, def] of alters) {
    if (!cols.has(name)) db.exec(`ALTER TABLE people ADD COLUMN ${name} ${def}`)
  }
}

export function createStore(path = ':memory:', seed = true, clock = Date.now) {
  const db = connect(path)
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
    CREATE TABLE IF NOT EXISTS people(
      id INTEGER PRIMARY KEY,name TEXT,year INTEGER,sex TEXT,med TEXT,daily INTEGER,days INTEGER,
      relative INTEGER,lookup TEXT,condition TEXT DEFAULT 'Tăng huyết áp',
      dispensed INTEGER DEFAULT 30,elapsedDays INTEGER DEFAULT 20,relativeName TEXT DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS readings(
      id INTEGER PRIMARY KEY,person INTEGER NOT NULL,at INTEGER NOT NULL,
      sys INTEGER NOT NULL,dia INTEGER NOT NULL,callId INTEGER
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
    `)
  ensureColumns(db)

  const upsertPerson = db.prepare(
    `INSERT INTO people(id,name,year,sex,med,daily,days,relative,lookup,condition,dispensed,elapsedDays,relativeName)
     VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)
     ON CONFLICT(id) DO UPDATE SET
       condition=excluded.condition,dispensed=excluded.dispensed,
       elapsedDays=excluded.elapsedDays,relativeName=excluded.relativeName`,
  )
  for (const p of people) {
    upsertPerson.run(
      p.id,
      p.name,
      p.year,
      p.sex,
      p.med,
      p.daily,
      p.days,
      Number(p.relative),
      normalize(p.name) + ' nb-' + String(p.id).padStart(4, '0'),
      p.condition,
      p.dispensed,
      p.elapsedDays,
      p.relativeName,
    )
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
  function open(person, callId, now, issue, quote, priority, detail = '') {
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
    if (priority === 0) {
      event(id, now, 'alert', 'Báo người trực (mô phỏng)')
      if (profile(person).relative)
        event(id, now, 'relative', 'Báo người thân đã đăng ký (mô phỏng)')
    }
    return id
  }
  function take(id, now) {
    expect(getCase(id)?.status === 'new', 'Ca này đã được nhận hoặc không tồn tại.', 409)
    run("UPDATE cases SET status='taken',taken=? WHERE id=?", now, id)
    event(id, now, 'take', 'Điều dưỡng Minh Anh tiếp nhận')
  }
  function close(id, now, action, note) {
    expect(getCase(id)?.status === 'taken', 'Ca chưa được nhận hoặc đã đóng.', 409)
    run("UPDATE cases SET status='closed',closed=? WHERE id=?", now, id)
    event(id, now, action, note)
    run(
      "UPDATE calls SET phase='ended' WHERE parent=? AND phase IN ('verify','callback','clarify')",
      id,
    )
  }

  if (seed)
    tx(() => {
      const now = clock()
      if (!one('SELECT count(*) n FROM readings').n) {
        const addReading = db.prepare('INSERT INTO readings(person,at,sys,dia) VALUES(?,?,?,?)')
        const jitter = [-3, 2, -1, 4, -2, 1, 3, -4, 0, 2, -2, 3, -1, 2, -3, 1, 4, -2, 0, 3, -1]
        for (const p of people) {
          const baseSys = 122 + (p.id % 5) * 2
          const baseDia = 75 + (p.id % 4)
          for (let k = 0; k < 21; k++) {
            addReading.run(
              p.id,
              now - (28 - k) * dayMs,
              baseSys + jitter[(k + p.id) % jitter.length],
              baseDia + Math.round(jitter[(k + p.id) % jitter.length] / 2),
            )
          }
          // Sau 21 mốc đầu: hồ sơ #2 có xu hướng tăng chậm vượt ngưỡng CUSUM h=10; hồ sơ #1 đang nhích nhẹ
          const tail =
            p.id === 2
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
            )
          })
        }
      }
      if (one('SELECT count(*) n FROM calls').n) return
      // Dữ liệu diễn thử trong 7 khoảng 24 giờ gần nhất.
      const sample = (person, at, row) => {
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
        )
      }
      for (let day = 6; day >= 0; day--) {
        const total = [17, 12, 15, 8, 13, 9, 10][day]
        for (let j = 0; j < total; j++) {
          const at = now - (day * 1440 + 45 + j * 70) * minute,
            person = ((day + j) % people.length) + 1
          if (j < [5, 4, 6, 3, 5, 2, 3][day]) {
            const id = sample(person, at, samples[1 + ((j + day) % 7)])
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
        const id = sample(i + 1, at, samples[i])
        if ([3, 4, 7].includes(i)) take(id, at + minute)
      }
    })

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
      expect(Number.isInteger(person) && !!profile(person))
      const now = clock()
      const id = insertCall(person, now, 'verify', [msg('bot', greeting)], parent)
      if (parent) event(parent, now, 'call', 'Bắt đầu gọi lại xác nhận #' + id)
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
            'INSERT INTO readings(person,at,sys,dia,callId) VALUES(?,?,?,?,?)',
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
          readingStatus = analyzeReadings(series)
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
      if (next.phase === 'case')
        caseId = open(c.person, id, now, next.issue, text, next.priority, next.detail)
      if (next.phase === 'confirmed')
        close(c.parent, now, 'confirm', 'Người bệnh xác nhận đã được hỗ trợ trong cuộc gọi #' + id)
      if (c.parent && ['failed', 'pending', 'case'].includes(next.phase))
        event(c.parent, now, 'pending', 'Chưa xác nhận được kết quả. Giữ ca mở.')
      return { ...getCall(id), caseId }
    })
  }

  // S1: Quy tắc leo thang từng bước khi người bệnh không bắt máy (Mục 5.1 & Hình 7).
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
        note = watchCase
          ? p.relative
            ? `S1 (lần 2 · hồ sơ theo dõi sát): Đã nhắn người thân (${p.relativeName || 'đã đăng ký'}) chưa liên lạc được — ghi rõ chưa phải báo khẩn.`
            : 'S1 (lần 2 · hồ sơ theo dõi sát): Hồ sơ chưa đăng ký người thân — chuyển mở ca sớm nếu tiếp tục không gặp.'
          : 'S1 (lần 2): Không bắt máy. Hẹn gọi lại sau 60 phút kèm gửi SMS nhắc bác (mô phỏng).'
      } else if (streak === 3) {
        note = p.relative
          ? `S1 (lần 3 trong ngày): Đã nhắn người thân (${p.relativeName || 'đã đăng ký'}) là chưa liên lạc được — ghi rõ chưa phải báo khẩn.`
          : 'S1 (lần 3 trong ngày): Chưa liên lạc được, hồ sơ không có người thân đăng ký — theo dõi sang ngày thứ hai.'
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
          )
        }
      }
      if (c.parent) {
        event(c.parent, now, 'missed', `Gọi lại xác nhận #${id} không bắt máy (lần ${streak}).`)
      }
      c.turns.push(msg('bot', note))
      run("UPDATE calls SET phase='missed',turns=? WHERE id=?", JSON.stringify(c.turns), id)
      return { ...getCall(id), caseId, streak }
    })
  }

  function readings(personId) {
    return all('SELECT at,sys,dia,callId FROM readings WHERE person=? ORDER BY at,id', personId)
  }

  function state() {
    return {
      people,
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
