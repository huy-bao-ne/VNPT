import { DatabaseSync } from 'node:sqlite'
import {dialogueBranch} from './assistant.js'
import { greeting, question, step,normalize } from './dialogue.js'

export const people = [
  ['Nguyễn Thị Lan', 1954, 'Nữ'],
  ['Trần Văn Minh', 1958, 'Nam'],
  ['Lê Thị Hồng', 1951, 'Nữ'],
  ['Phạm Văn Tư', 1956, 'Nam'],
  ['Hoàng Thị Mai', 1959, 'Nữ'],
  ['Võ Thanh Sơn', 1953, 'Nam'],
  ['Đặng Thị Hoa', 1950, 'Nữ'],
  ['Bùi Văn Nam', 1960, 'Nam'],
  ['Đỗ Thị Thu', 1957, 'Nữ'],
  ['Phan Văn An', 1955, 'Nam'],
  ['Ngô Thị Hà', 1952, 'Nữ'],
  ['Vũ Quốc Huy', 1958, 'Nam'],
].map(([name, year, sex], i) => ({
  id: i + 1,
  name,
  year,
  sex,
  med: 'Amlodipin',
  daily: 1,
  days: 7,
  relative: i !== 2,
}))
export const active = ['verify', 'ask', 'clarify', 'count', 'callback','follow']
const minute = 60000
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
    CREATE TABLE IF NOT EXISTS people(id INTEGER PRIMARY KEY,name TEXT,year INTEGER,sex TEXT,med TEXT,daily INTEGER,days INTEGER,relative INTEGER,lookup TEXT);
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
    `)
  const add=db.prepare('INSERT OR IGNORE INTO people VALUES(?,?,?,?,?,?,?,?,?)')
  for(const p of people)add.run(p.id,p.name,p.year,p.sex,p.med,p.daily,p.days,Number(p.relative),normalize(p.name)+' nb-'+String(p.id).padStart(4,'0'))
  const profile=id=>db.prepare('SELECT * FROM people WHERE id=?').get(id)
  const run = (sql, ...args) => db.prepare(sql).run(...args).lastInsertRowid
  const one = (sql, ...args) => db.prepare(sql).get(...args)
  const all = (sql) => db.prepare(sql).all()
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
      if (one('SELECT count(*) n FROM calls').n) return
      const now = clock()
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
  function respond(id, text, version, signal = null, decision=null) {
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
        p=profile(c.person),
        base=step(c,p,text,signal),
        next=dialogueBranch(c,p,text,base,decision)
      if(c.turns.length>=39 && active.includes(next.phase))Object.assign(next,{phase:'case',priority:1,issue:'Cần người trực tiếp tục',reply:'Cháu đã chuyển lời để nhân viên hỗ trợ bác ạ.'})
      const verifying = c.phase === 'verify' && next.phase !== 'case'
      c.turns.push(
        { ...msg('user', verifying ? '[Đã ẩn câu trả lời xác minh]' : text), signal },
        {...msg('bot', next.reply),decision},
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
    getCall,profile,getCase,
    start,
    respond,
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
