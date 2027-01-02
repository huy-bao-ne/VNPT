import { contextOf, inspect, normalize, parsePillCount, urgentIssue } from '../dialogue.js'
import { analyzeReadings, parseBloodPressure } from '../cusum.js'
import { symptomsIn } from './risk.js'
import { FORGOT } from './answers.js'

const DAY = 86400000
const VN = 7 * 3600000
// Triệu chứng im ắng lâu hơn mốc này thì không chủ động hỏi lại nữa.
const RECALL_DAYS = 30
const day = (at) => Math.floor((at + VN) / DAY)
const hour = (at) => Math.floor(((at + VN) % DAY) / 3600000)
const up = (s) => s[0].toUpperCase() + s.slice(1)
const low = (s) => s[0].toLowerCase() + s.slice(1)

// Cách gọi ngắn để đọc thành câu, tên đầy đủ đã có ở bảng nguy cơ.
const SPOKEN = {
  swelling: 'sưng chân',
  dizzy: 'chóng mặt',
  headache: 'đau đầu',
  breath: 'hụt hơi, ho',
  sugar: 'vã mồ hôi, run tay',
  foot: 'tê hoặc có vết ở bàn chân',
  fluid: 'tăng cân nhanh',
  worse: 'khó chịu trong người',
}
const MEDICINE = { adherence: 'Uống thuốc theo đơn', supply: 'Số thuốc còn lại' }
export const ADDRESSES = ['ông', 'bà', 'bác', 'cô', 'chú', 'anh', 'chị']
export const MEMORY_STATUS = ['open', 'improving', 'resolved']

export function relativeDay(at, now) {
  const n = day(now) - day(at)
  if (n <= 0) return 'lúc nãy'
  return ['', 'hôm qua', 'hôm kia'][n] || (n < 14 ? n + ' hôm trước' : 'lần gọi trước')
}

// Xưng hô theo tuổi và giới tính, bác sĩ có thể chọn lại.
export function addressOf(person, now, chosen = '') {
  if (ADDRESSES.includes(chosen)) return chosen
  const age = new Date(now + VN).getUTCFullYear() - person.year
  const woman = normalize(person.sex || '') === 'nu'
  if (age >= 80) return woman ? 'bà' : 'ông'
  if (age >= 55 || !age) return 'bác'
  if (age >= 40) return woman ? 'cô' : 'chú'
  return woman ? 'chị' : 'anh'
}
// Lời mẫu viết theo “bác, cháu”. Không đụng tới “bác sĩ”.
export function speakTo(text, address) {
  if (!address || address === 'bác') return text
  const swap = (s, from, to) =>
    s.replace(new RegExp(`(?<!\\p{L})${from}(?!\\p{L})(?! sĩ)`, 'giu'), (m) =>
      m[0] === m[0].toUpperCase() ? up(to) : to,
    )
  const out = swap(text, 'bác', address)
  return ['anh', 'chị'].includes(address) ? swap(out, 'cháu', 'em') : out
}

// Bản của một lượt được phép gửi ra dịch vụ ngoài: không kèm lời kể cũ, không kèm tên.
export const outsideText = (turn) => turn.recall || turn.text
export const spokenText = (turn) => (turn.name ? turn.text.replace(' ' + turn.name, '') : turn.text)

const clauses = (text) =>
  text
    .normalize('NFC')
    .toLowerCase()
    .replaceAll('đỡ', 'bớt')
    .split(/[,.!?;]|(?<!\p{L})(?:nhưng|tuy nhiên)(?!\p{L})/u)
    .map(normalize)
    .filter(Boolean)
const NOT_BETTER = /\b(?:khong|chua|chang)(?: thay| he| duoc)* (?:bot|het|khoi|giam|khoe|on)\b/
const GONE = /\b(?:het|khoi)(?: han| roi| hoan toan)|\bkhong con\b|\b(?:het|khoi)$/
const EASED = /\b(?:bot|giam|thuyen giam)\b/

const symptomName = (id, text) => {
  if (id !== 'fatigue') return SPOKEN[id]
  const line = normalize(text)
  if (/kho ngu|mat ngu|tinh giac/.test(line)) return 'khó ngủ'
  return /\ban\b/.test(line) && !/\bmet\b/.test(line) ? 'ăn uống kém' : 'mệt'
}
const TOOK = /\buong(?: thuoc)?(?: (?:deu|du|day du|dung gio))*(?: roi| xong| deu| du| day du)\b/

// Tách một câu thành từng điều cần nhớ. Câu “chóng mặt, sáng nay quên uống thuốc” có hai điều.
export function factsIn(text, person = {}) {
  const facts = new Map()
  const add = (f) => facts.set(f.topic, f)
  const danger = inspect(text)
  // Chuyện của người khác không được ghi vào trí nhớ về người bệnh.
  if (danger.risk === 'urgent' && !danger.who && !danger.symptoms.includes('huyet ap nguy kich')) {
    const label = urgentIssue(text)
    if (label !== 'Yêu cầu hỗ trợ khẩn')
      add({ kind: 'symptom', topic: 'danger:' + normalize(label), text: label, status: 'open' })
  }
  // Tiền sử nhiều năm trước, câu hỏi giả định không phải triệu chứng cần theo dõi.
  const { mentions } = contextOf(text)
  const story =
    mentions.length > 0 && mentions.every((m) => m.hypothetical || (m.time === 'past' && !m.recent))
  const symptoms = story ? [] : symptomsIn(text)
  for (const id of symptoms) {
    // “Chóng mặt nặng hơn” là diễn biến của chóng mặt, không phải một triệu chứng khác.
    if (id === 'worse' && (symptoms.length > 1 || facts.size)) continue
    if (id === 'adherence')
      add({ kind: 'medicine', topic: id, text: 'Quên uống thuốc', status: 'open' })
    else if (id === 'supply')
      add({ kind: 'medicine', topic: id, text: 'Báo sắp hết thuốc', status: 'open' })
    else add({ kind: 'symptom', topic: id, text: up(symptomName(id, text)), status: 'open' })
  }
  // “Hết chóng mặt rồi”, hoặc “… nhưng hôm nay hết rồi” nói tiếp về điều vừa kể trước đó.
  const told = new Set()
  const illness = (id) => id === 'fatigue' || Object.hasOwn(SPOKEN, id)
  for (const part of clauses(text)) {
    const named = symptomsIn(
      part.replace(/\b(?:het|bot|giam|khong con|khoi)\b(?: han)?/g, ' '),
    ).filter(illness)
    const state = NOT_BETTER.test(part)
      ? ''
      : GONE.test(part) || (named.length && /\b(?:het|khoi|khong con)\b/.test(part))
        ? 'resolved'
        : EASED.test(part)
          ? 'improving'
          : ''
    if (state && !/thuoc|vien/.test(part))
      for (const topic of named.length ? named : told)
        add({
          kind: 'symptom',
          topic,
          text: facts.get(topic)?.text || up(symptomName(topic, text)),
          status: state,
          // Chưa từng kể triệu chứng này thì câu phủ định không tạo ra trí nhớ mới.
          onlyKnown: !facts.has(topic),
        })
    for (const id of symptomsIn(part).filter(illness)) told.add(id)
    if (TOOK.test(part) && !/\b(?:quen|chua|khong|bo)\b/.test(part) && !facts.has('adherence'))
      add({
        kind: 'medicine',
        topic: 'adherence',
        text: 'Đã uống thuốc theo đơn',
        status: 'resolved',
      })
  }
  const pills = parsePillCount(normalize(text))
  if (pills !== null) {
    // Chỉ ghi tên thuốc khi người bệnh tự đọc đúng tên trong đơn, không điền thay.
    const named = person.med && normalize(text).includes(normalize(person.med))
    const enough = person.days && Math.floor(pills / (person.daily || 1)) >= person.days
    add({
      kind: 'medicine',
      topic: 'supply',
      text: `Còn ${pills} viên ${named ? person.med : 'thuốc, chưa rõ tên'}`,
      status: enough ? 'resolved' : 'open',
    })
  }
  const bp = parseBloodPressure(text)
  if (bp?.dia)
    add({
      kind: 'vital',
      topic: 'bp',
      text: `Huyết áp ${bp.sys}/${bp.dia} mmHg`,
      status: 'noted',
    })
  const line = normalize(text)
  if (/tai kham|lich hen/.test(line))
    add({ kind: 'appointment', topic: 'visit', text: 'Hỏi về lịch tái khám', status: 'open' })
  return [...facts.values()]
}

const VAGUE = /\b(?:khong|chua) (?:biet|ro|chac|nho)\b/
// Hiểu câu trả lời ngắn theo đúng câu vừa hỏi. Trả về null khi chưa chắc.
export function interpret(item, text) {
  const parts = clauses(text)
  let line = parts.join(' , ')
  if (VAGUE.test(line)) return null
  if (item.kind === 'symptom') {
    const fact = { kind: 'symptom', topic: item.topic, text: item.text }
    const told = factsIn(text).find((f) => f.topic === item.topic)
    if (told) return { ...fact, status: told.status }
    // “Chỉ còn 2 viên”, “đổi lịch khám” là chuyện khác, không phải câu trả lời về triệu chứng.
    line = parts
      .filter((part) => !/\b(?:thuoc|vien|lich|kham|bac si|huyet ap)\b/.test(part))
      .join(' , ')
    if (!line) return null
    if (NOT_BETTER.test(line)) return { ...fact, status: 'open' }
    if (EASED.test(line) || /^(?:da )?do (?:nhieu|hon)\b/.test(line))
      return { ...fact, status: 'improving' }
    if (
      GONE.test(line) ||
      /^(?:da |a )?khong(?: a| chau| oi| dau| thay| bi| con| nua)*(?: ,|$)/.test(line)
    )
      return { ...fact, status: 'resolved' }
    if (/\bkhoe\b|\bvan on\b|\bon roi\b|\bbinh thuong\b/.test(line) && !/\bkhong\b/.test(line))
      return { ...fact, status: 'improving' }
    if (
      /\bcon\b|\bvan\b|\bnhu cu\b|\bthinh thoang\b|\bnang hon\b/.test(line) ||
      /^(?:da )?(?:co|u|vang|hoi)\b/.test(line) ||
      symptomsIn(text).includes(item.topic)
    )
      return { ...fact, status: 'open' }
    return null
  }
  if (item.kind === 'reason') {
    const fact = { kind: 'medicine', topic: 'adherence', status: 'open' }
    if (/\b(?:quen|bo|ngung|nghi|so|ngai|chan|khong muon)\b/.test(line))
      return { ...fact, text: 'Quên uống thuốc', missed: true }
    return { ...fact, text: 'Chưa uống thuốc lúc được hỏi' }
  }
  if (item.kind === 'medicine') {
    const fact = { kind: 'medicine', topic: 'adherence' }
    if (/\b(?:khong|chua)(?: bao gio| he| co)* (?:quen|bo)\b/.test(line))
      return { ...fact, text: 'Đã uống thuốc theo đơn', status: 'resolved' }
    if (/\b(?:quen|bo|ngung|nghi)\b|\bkhong(?: co)? uong\b/.test(line))
      return { ...fact, text: 'Quên uống thuốc', status: 'open', missed: true }
    if (/\bchua\b/.test(line))
      return { ...fact, text: 'Chưa uống thuốc lúc được hỏi', status: 'open' }
    // “Đỡ nhiều rồi” nói về sức khỏe, không phải đã uống thuốc.
    if (
      !/\b(?:uong|thuoc)\b/.test(line) &&
      /\b(?:do (?:nhieu|hon|roi)|khoe|het|khoi|bot|giam)\b/.test(line)
    )
      return null
    if (
      !text.includes('?') &&
      /\broi\b|\b(?:da|vua|moi|co) uong\b|\buong (?:xong|deu|du|day du|luc|hoi)\b|^(?:da|vang|co|u)(?: a| chau| co)*(?: ,|$)/.test(
        line,
      )
    )
      return { ...fact, text: 'Đã uống thuốc theo đơn', status: 'resolved' }
    return null
  }
  // “Thuốc còn đủ tới ngày tái khám không?”: ở đây “không” nghĩa là thiếu.
  if (item.topic === 'supply' && /\bdu\b/.test(normalize(item.recall))) {
    const fact = { kind: 'medicine', topic: 'supply' }
    if (
      /^(?:da )?(?:khong|chua)(?: du| a| chau| oi| dau)*(?: ,|$)|\b(?:khong|chua) du\b|(?<!khong )\bthieu\b/.test(
        line,
      )
    )
      return { ...fact, text: 'Thuốc không đủ tới ngày tái khám', status: 'open', missed: true }
    // “Nhức dữ lắm” bỏ dấu cũng thành “du”, nên câu có dấu phải đúng chữ “đủ”.
    const said = text.normalize('NFC').toLowerCase()
    const enough =
      normalize(said) === said ? /\bdu\b/.test(line) : /(?<!\p{L})đủ(?!\p{L})/u.test(said)
    if (
      enough ||
      /\bcon nhieu\b|\bkhong thieu\b|^(?:da |vang )?(?:van )?con(?: a| chau| ma| oi)*(?: ,|$)|^(?:da|vang|co|u)(?: a| chau)*(?: ,|$)/.test(
        line,
      )
    )
      return { ...fact, text: 'Thuốc còn đủ tới ngày tái khám', status: 'resolved' }
  }
  return null
}

const SUGGEST = {
  symptom: ['Đỡ nhiều rồi cháu.', 'Hết hẳn rồi cháu.', 'Vẫn còn cháu ạ.'],
  medicine: ['Bác uống rồi.', 'Sáng nay bác quên uống thuốc.', 'Bác chưa uống.'],
  reason: ['Bác quên.', 'Lát ăn xong bác uống.', 'Uống vào bác thấy mệt.'],
  open: ['Không ạ.', 'Bác thấy chóng mặt.', 'Bác muốn gặp bác sĩ.'],
}

// Chưa uống thuốc thì hỏi vì sao, để bác sĩ biết là quên, hết thuốc hay thấy khó chịu.
const WHY_SAY = 'Bác chưa uống là do quên, do hết thuốc hay do thấy khó chịu trong người ạ?'
const REMAIN_SAY = 'Bác còn thấy khó chịu chỗ nào nữa không ạ?'
const REMAIN = { kind: 'open', topic: 'remain', say: REMAIN_SAY, recall: REMAIN_SAY }
const WHY_NOT = { kind: 'reason', topic: 'adherence', say: WHY_SAY, recall: WHY_SAY }

export function memoryKeeper(db) {
  const run = (sql, ...args) => db.prepare(sql).run(...args).lastInsertRowid
  const one = (sql, ...args) => db.prepare(sql).get(...args)
  const all = (sql, ...args) => db.prepare(sql).all(...args)

  const log = (memory, person, at, action, row) =>
    run(
      `INSERT INTO memory_log(memory,person,at,action,status,text,quote,callId,turn,actor)
       VALUES(?,?,?,?,?,?,?,?,?,?)`,
      memory,
      person,
      at,
      action,
      row.status,
      row.text,
      row.quote || null,
      row.callId || null,
      row.turn || null,
      row.actor || null,
    )
  const active = (person) =>
    all(
      'SELECT * FROM patient_memory WHERE person=? AND active=1 ORDER BY updated DESC,id DESC',
      person,
    )
  const find = (person, topic) =>
    one('SELECT * FROM patient_memory WHERE person=? AND topic=? AND active=1', person, topic)

  function insert(person, now, row) {
    const id = Number(
      run(
        `INSERT INTO patient_memory(person,kind,topic,text,status,quote,source,callId,turn,at,updated,actor,active)
         VALUES(?,?,?,?,?,?,?,?,?,?,?,?,1)`,
        person,
        row.kind,
        row.topic,
        row.text,
        row.status,
        row.quote || null,
        row.source,
        row.callId || null,
        row.turn || null,
        now,
        now,
        row.actor || null,
      ),
    )
    log(id, person, now, 'new', row)
    return id
  }
  // Mỗi điều chỉ có một dòng, mọi lần thay đổi nằm trong nhật ký kèm câu nói và cuộc gọi gốc.
  function keep(person, now, fact, where) {
    const row = { ...fact, ...where, source: 'call' }
    const old = find(person, fact.topic)
    if (!old) return fact.onlyKnown ? null : insert(person, now, row)
    // Tên do bác sĩ sửa được giữ nguyên, chỉ tình trạng thay đổi theo lời kể mới.
    if (old.actor && fact.kind === 'symptom') row.text = old.text
    run(
      'UPDATE patient_memory SET text=?,status=?,quote=?,callId=?,turn=?,source=?,updated=? WHERE id=?',
      row.text,
      row.status,
      row.quote,
      row.callId,
      row.turn,
      row.source,
      now,
      old.id,
    )
    log(
      old.id,
      person,
      now,
      old.status === 'resolved' && row.status === 'open' ? 'again' : 'update',
      row,
    )
    return old.id
  }

  // Chỉ gọi sau khi đã xác minh đúng người bệnh.
  function learn({ person, callId, turn, text, heard, now, frame }) {
    // Explicit reassignment only. Keep the old quote and audit correction. Never retire clinician records.
    const changed = new Set()
    if (/(?:không phải|nhầm người|nhầm rồi|nói lộn) (?:là )?(?:bác|tui|tôi|mình)/iu.test(text)) {
      const { mentions } = contextOf(text)
      for (const item of mentions.filter(
        (m) => m.subject === 'other' && !m.hypothetical && m.polarity === 'positive',
      )) {
        const topic = {
          dizziness: 'dizzy',
          headache: 'headache',
          fatigue: 'fatigue',
          swelling: 'swelling',
        }[item.symptom]
        if (!topic || !mentions.some((m) => m.subject === 'self' && m.symptom === item.symptom))
          continue
        changed.add(topic)
        const old = find(person.id, topic)
        if (
          !old ||
          old.actor ||
          old.source !== 'call' ||
          old.kind !== 'symptom' ||
          old.status === 'resolved'
        )
          continue
        run(
          'UPDATE patient_memory SET active=0,updated=? WHERE person=? AND id=? AND active=1',
          now,
          person.id,
          old.id,
        )
        log(old.id, person.id, now, 'correct_subject', { ...old, quote: text, callId, turn })
      }
    }
    const facts = factsIn(text, person).filter((f) => f.topic !== heard?.topic)
    if (heard?.kind === 'instruction') {
      const row = one(
        'SELECT * FROM patient_memory WHERE id=? AND person=? AND active=1',
        heard.id,
        person.id,
      )
      if (row) {
        run('UPDATE patient_memory SET updated=? WHERE id=?', now, row.id)
        log(row.id, person.id, now, 'answer', { ...row, quote: text, callId, turn, actor: null })
      }
    } else if (heard) facts.unshift(heard)
    for (const f of facts) {
      if (
        f.kind === 'symptom' &&
        (changed.has(f.topic) || (frame?.needsConfirmation && find(person.id, f.topic)))
      )
        continue
      keep(person.id, now, f, { quote: text, callId, turn })
    }
    return facts
  }

  const lastBp = (person, now) =>
    one(
      `SELECT sys,dia,at FROM readings WHERE person=? AND at>? AND dia IS NOT NULL ORDER BY at DESC,id DESC LIMIT 1`,
      person,
      now - 14 * DAY,
    )

  // Câu hỏi theo bệnh nền, xoay vòng qua các cuộc gọi và bỏ qua điều đã biết trong ngày.
  function protocolItem(p, call, now, { medicine, limits, skip = new Set(), personal = false }) {
    const protocol = one(
      'SELECT questions,version FROM clinical_protocols WHERE code=?',
      p.protocol,
    )
    const prompts = JSON.parse(protocol?.questions || '[]').filter(
      (q) => typeof q === 'string' && q.trim(),
    )
    if (!prompts.length) return null
    const last = all(
      "SELECT turns FROM calls WHERE person=? AND id<? AND phase NOT IN ('failed','verify','missed','ended') AND parent IS NULL ORDER BY id DESC LIMIT 5",
      call.person,
      call.id,
    )
      .map((c) => JSON.parse(c.turns).find((t) => t.protocol?.code === p.protocol))
      .find(Boolean)
    const lastIdx = last ? (last.protocol.q ?? prompts.findIndex((q) => last.text.includes(q))) : -1
    const about = (q) => {
      const line = normalize(q)
      if (/do huyet ap/.test(line)) return ['bp']
      const symptoms = symptomsIn(q)
      if (symptoms.length) return symptoms
      return /\b(thuoc|vien|vi|xit|but tiem)\b/.test(line) ? ['supply'] : []
    }
    const order = prompts.map((_, i) => (lastIdx + 1 + i) % prompts.length)
    const known = (i) => about(prompts[i]).some((t) => skip.has(t))
    let q = order.find((i) => !known(i))
    let text = ''
    if (personal) {
      const latest = lastBp(call.person, now)
      const status = latest
        ? analyzeReadings(
            all(
              'SELECT at,sys,dia FROM readings r WHERE person=? AND id>COALESCE((SELECT after_id FROM baseline_resets WHERE person=r.person),0) ORDER BY at,id',
              call.person,
            ),
            limits,
          ).status
        : 'normal'
      const bp = prompts.findIndex((x) => about(x)[0] === 'bp')
      if (bp >= 0 && status !== 'normal' && !skip.has('bp')) q = bp
      if (q !== undefined && q === bp && latest)
        text = `${up(relativeDay(latest.at, now))} huyết áp của bác là ${latest.sys}/${latest.dia}. Hôm nay bác đo được bao nhiêu ạ?`
    }
    const low = medicine?.lowBeforeVisit && !skip.has('supply')
    const supply = low
      ? prompts.findIndex((x) => /\b(thuoc|vien|vi|xit|but tiem)\b/.test(normalize(x)))
      : -1
    if (supply >= 0 && !text) q = supply
    if (q === undefined) return null
    const recall = prompts[q]
    text ||= recall
    if (low && supply < 0)
      text += ` Theo lịch cấp đơn, thuốc ${p.med} ước tính còn khoảng ${medicine.estimatedLeft} viên cho ${p.days} ngày tới hẹn — lát nữa bác đếm giúp cháu nhé.`
    return {
      kind: 'protocol',
      topic: about(recall)[0] || 'protocol',
      say: text,
      recall,
      protocol: { code: p.protocol, version: protocol.version, lowMedHint: Boolean(low), q },
    }
  }

  // Kế hoạch hỏi cho cuộc gọi này. Chỉ lập sau khi xác minh, và chỉ từ trí nhớ của đúng hồ sơ này.
  function plan(p, call, now, { medicine, limits }) {
    const rows = active(p.id)
    const before = all(
      'SELECT callId,at,asked FROM call_summaries WHERE person=? AND callId<? ORDER BY callId DESC LIMIT 10',
      p.id,
      call.id,
    )
    if (!rows.some((r) => r.kind !== 'address') && !before.length) return null
    const today = (at) => day(at) === day(now)
    const known = new Set(
      rows.filter((r) => r.source === 'call' && today(r.updated)).map((r) => r.topic),
    )
    const bp = lastBp(p.id, now)
    if (bp && today(bp.at)) known.add('bp')
    const supply = rows.find((r) => r.topic === 'supply')
    if (supply && supply.updated > now - 3 * DAY) known.add('supply')
    const items = []
    const rank = (r) => (r.topic.startsWith('danger:') ? 0 : r.status === 'open' ? 1 : 2)
    const symptoms = rows
      .filter(
        (r) =>
          r.kind === 'symptom' &&
          ['open', 'improving'].includes(r.status) &&
          // Dấu hiệu khẩn chưa hết thì vẫn hỏi lại, kể cả khi vừa nói trong ngày.
          (!known.has(r.topic) || r.topic.startsWith('danger:')) &&
          r.updated > now - RECALL_DAYS * DAY,
      )
      .sort((a, b) => rank(a) - rank(b) || b.updated - a.updated)
      .slice(0, 2)
    for (const r of symptoms) {
      const name = low(r.text)
      const when = relativeDay(r.updated, now)
      const recall = `${today(r.updated) ? 'Bây giờ' : 'Hôm nay'} bác còn thấy ${name} không ạ?`
      const told =
        r.source === 'doctor' && !r.callId
          ? `Dạ, bác sĩ có ghi là bác bị ${name}.`
          : r.status === 'improving'
            ? `Dạ, ${when} bác nói là đã đỡ ${name}.`
            : `Dạ, ${when} bác có chia sẻ với cháu là bác bị ${name}.`
      items.push({
        kind: 'symptom',
        topic: r.topic,
        id: r.id,
        text: r.text,
        say: `${told} ${recall}`,
        recall,
        since: r.updated,
      })
    }
    const took = rows.find((r) => r.topic === 'adherence')
    const recent = took
      ? all('SELECT status FROM memory_log WHERE memory=? ORDER BY id DESC LIMIT 2', took.id)
      : []
    // Đã uống đều hai lần hỏi liên tiếp thì giãn ra, ba ngày mới hỏi lại.
    const steady =
      recent.length === 2 &&
      recent.every((r) => r.status === 'resolved') &&
      day(now) - day(took.updated) < 3
    const h = hour(now)
    // Sau nửa đêm chưa tới giờ uống thuốc, nên chỉ hỏi nếu hôm qua chưa rõ đã uống.
    const night = h < 4 && took?.status === 'resolved' && day(now) - day(took.updated) === 1
    if (p.med && !known.has('adherence') && !steady && !night) {
      const say = `Dạ, ${h < 4 ? 'hôm qua' : h < 18 ? 'sáng nay' : 'hôm nay'} bác đã uống thuốc theo đơn của bác sĩ chưa ạ?`
      items.push({
        kind: 'medicine',
        topic: 'adherence',
        say,
        recall: say,
        again: took?.status === 'open',
      })
    }
    const orders = rows.filter((r) => r.kind === 'instruction' && r.status === 'open')
    for (const r of orders.filter((x) => x.text.endsWith('?')).slice(0, 2)) {
      const done = one(
        "SELECT at FROM memory_log WHERE memory=? AND action='answer' ORDER BY id DESC LIMIT 1",
        r.id,
      )
      if (!done || !today(done.at))
        items.push({
          kind: 'instruction',
          topic: r.topic,
          id: r.id,
          say: 'Dạ, bác sĩ có dặn cháu hỏi thêm. ' + r.text,
          recall: 'Trợ lý hỏi theo chỉ dẫn của bác sĩ.',
        })
    }
    const condition = protocolItem(p, call, now, {
      medicine,
      limits,
      personal: true,
      skip: new Set([...known, ...symptoms.map((r) => r.topic)]),
    })
    if (condition) items.push(condition)
    const other = 'Bác còn thấy khó chịu gì khác hay cần phòng khám hỗ trợ gì không ạ?'
    items.push({ kind: 'open', topic: 'open', say: other, recall: other })

    const close = orders
      .filter((x) => !x.text.endsWith('?'))
      .slice(0, 2)
      .map((r) => {
        return 'Bác sĩ dặn: ' + r.text.replace(/[.!]*$/, '.')
      })
    const reminded = before.some(
      (s) => day(now) - day(s.at) < 2 && JSON.parse(s.asked).includes('visit'),
    )
    const visit = p.days <= 1 || (p.days <= 7 && !reminded)
    if (visit)
      close.push(
        p.days <= 0
          ? 'Hôm nay là ngày bác tái khám ạ.'
          : // Hồ sơ mẫu chỉ lưu số ngày cố định, chưa có ngày hẹn thật nên không đọc con số.
            'Sắp tới lịch tái khám rồi, bác nhớ giúp cháu nhé.',
      )
    return { items, close, visit, asked: [], reported: '' }
  }

  // Tạo lượt nói tiếp theo của trợ lý từ kế hoạch.
  function ask(state, ack = '') {
    const [item, ...items] = state.items
    const say = ack ? up(item.say.replace(/^Dạ, /, '')) : item.say
    return {
      phase: 'ask',
      reply: [ack, say].filter(Boolean).join(' '),
      recall: item.recall,
      suggestions: SUGGEST[item.kind],
      protocol: item.protocol,
      plan: { ...state, items, now: item, tries: 0, asked: [...state.asked, item.topic] },
    }
  }
  function finish(state, ack) {
    const asked = state.visit ? [...state.asked, 'visit'] : state.asked
    const end = state.reported
      ? 'Dạ, cháu đã ghi nhận tình trạng của bác để bác sĩ theo dõi ạ.'
      : ack || 'Cảm ơn bác đã chia sẻ.'
    return {
      phase: state.reported ? 'case' : 'done',
      ...(state.reported ? { issue: state.reported, priority: 1, reported: true } : {}),
      reply: [end, ...state.close, state.reported ? '' : 'Cháu xin phép kết thúc cuộc gọi ạ.']
        .filter(Boolean)
        .join(' '),
      recall: 'Trợ lý kết thúc cuộc gọi.',
      plan: { ...state, items: [], now: null, asked },
    }
  }

  // Xét câu trả lời theo kế hoạch. “next” là kết quả của bộ luật chung, luôn được ưu tiên khi
  // có dấu hiệu khẩn, diễn biến nặng hơn, hoặc người bệnh chuyển sang việc khác.
  function follow({ state, next, text, person, signal, unsure = false, better = false }) {
    const item = state?.now
    if (!state || next.priority === 0) return next
    const running = ['clarify', 'count', 'follow'].includes(next.phase)
    // Việc xen ngang đã xong thì quay lại các câu còn lại.
    if (!item) {
      if (running) return { ...next, plan: state }
      if (!['ask', 'done'].includes(next.phase) || next.source) return next
      if (state.items.length) return ask(state, 'Dạ, cháu ghi nhận ạ.')
      return state.reported ? finish(state, '') : next
    }
    const heard = signal === 'unclear' ? null : interpret(item, text)
    const facts = factsIn(text, person)
    const topics = new Set(facts.map((f) => f.topic))
    if (heard && item.topic.startsWith('danger:') && heard.status === 'open')
      return {
        phase: 'case',
        priority: 0,
        issue: item.text,
        detail: `Đã báo ${relativeDay(item.since, state.at)}, nay vẫn còn.`,
        reply:
          'Nếu cần cấp cứu tại Việt Nam, bác hãy gọi ngay 115 hoặc nhờ người bên cạnh gọi. CareLoop chỉ mô phỏng báo khẩn, chưa gọi thay bác.',
        heard,
      }
    const generic =
      next.phase === 'done' ||
      (next.phase === 'ask' && !next.source) ||
      (next.phase === 'case' && next.issue === 'Cần kiểm tra lời kể')
    const same =
      heard &&
      next.phase === 'case' &&
      facts.length > 0 &&
      facts.every((f) => f.topic === item.topic || f.status !== 'open')
    // Hỏi về bệnh thì trả lời xong vẫn quay lại câu đang dở.
    if (next.phase === 'ask' && next.source)
      return state.tries
        ? next
        : { ...next, reply: `${next.reply} ${item.recall}`, plan: { ...state, tries: 1 } }
    if (!generic && !same)
      return { ...next, heard, ...(running ? { plan: { ...state, now: null } } : {}) }

    const rest = { ...state, items: state.items.filter((x) => !topics.has(x.topic)) }
    const reports = []
    const note = (issue, detail) => {
      reports.push({ issue, detail })
      rest.reported = [rest.reported, rest.reported ? low(issue) : issue].filter(Boolean).join(', ')
    }
    const go = (ack, extra = {}) => ({
      ...(rest.items.length ? ask(rest, ack) : finish(rest, ack)),
      ...extra,
      ...(reports.length
        ? {
            report: {
              issue: reports.map((r, i) => (i ? low(r.issue) : r.issue)).join(', '),
              detail: reports.map((r) => r.detail).join(' '),
              priority: 1,
            },
          }
        : {}),
    })
    // Không nhớ đã uống chưa thì dễ uống lặp liều, nên báo bác sĩ thay vì hỏi dồn.
    if (unsure && item.kind === 'medicine') {
      note('Không nhớ đã uống thuốc chưa', 'Người bệnh không nhớ hôm nay đã uống thuốc chưa.')
      return go(FORGOT)
    }
    // Triệu chứng mới kể xen vào câu trả lời thì báo ngay rồi hỏi tiếp, không bỏ dở câu đang hỏi.
    const others = facts.filter(
      (f) => f.kind === 'symptom' && f.status === 'open' && f.topic !== item.topic,
    )
    if (others.length) {
      const names = others.map((f) => low(f.text)).join(', ')
      note(up(names), 'Người bệnh kể thêm trong cuộc gọi hỏi thăm.')
      if (!heard && ['symptom', 'medicine'].includes(item.kind) && !state.tries) {
        rest.items = [item, ...rest.items]
        rest.asked = rest.asked.slice(0, -1)
        const again = go(`Dạ, cháu ghi nhận bác bị ${names}.`)
        return { ...again, plan: { ...again.plan, tries: 1 } }
      }
      if (!heard) return go(`Dạ, cháu ghi nhận bác bị ${names}.`)
    }
    if (item.kind === 'instruction')
      return go('Dạ, cháu ghi lại để bác sĩ xem ạ.', {
        heard: { kind: 'instruction', topic: item.topic, id: item.id },
      })
    if (
      heard?.status === 'open' &&
      item.kind === 'symptom' &&
      /\bnang (?:hon|them)\b/.test(normalize(text)) &&
      !/\bkhong nang\b/.test(normalize(text))
    )
      return {
        phase: 'case',
        priority: 1,
        issue: item.text + ' nặng hơn',
        detail: `Đã báo ${relativeDay(item.since, state.at)}, nay nặng hơn.`,
        reply:
          'Bác hãy liên hệ ngay nhân viên y tế để được đánh giá. Nếu cần cấp cứu tại Việt Nam, hãy gọi 115. Ca ưu tiên trong ứng dụng chỉ là mô phỏng.',
        heard,
      }
    if (item.kind === 'reason' && !heard) return go('Dạ, cháu ghi nhận ạ.')
    if (heard) {
      const bad = heard.status === 'open'
      const serious = item.kind === 'symptom' || heard.missed || item.again
      if (bad && serious) {
        const issue =
          item.kind === 'symptom'
            ? item.text
            : heard.topic === 'supply'
              ? 'Sắp hết thuốc'
              : 'Quên uống thuốc'
        note(
          issue,
          item.kind === 'symptom'
            ? `Đã báo ${relativeDay(item.since, state.at)}, nay vẫn còn.`
            : heard.topic === 'supply'
              ? 'Người bệnh báo thuốc không đủ tới ngày tái khám.'
              : 'Người bệnh chưa uống thuốc theo đơn khi được hỏi.',
        )
        if (item.kind === 'medicine' && heard.topic === 'adherence' && !heard.missed)
          rest.items = [WHY_NOT, ...rest.items]
        return go('Dạ, cháu ghi nhận để bác sĩ theo dõi ạ.', { heard })
      }
      if (bad && item.kind === 'medicine' && heard.topic === 'adherence')
        rest.items = [WHY_NOT, ...rest.items]
      const ack = bad
        ? 'Dạ, cháu ghi nhận ạ.'
        : item.kind !== 'symptom'
          ? 'Dạ, cháu cảm ơn bác.'
          : heard.status === 'improving'
            ? 'Dạ, cháu mừng vì bác đã đỡ.'
            : `Dạ, cháu ghi nhận là bác đã hết ${low(item.text)}.`
      return go(ack, { heard })
    }
    // “Đỡ hơn” chưa chắc là hết, nên hỏi thêm một lần xem còn khó chịu chỗ nào.
    if (better && ['open', 'protocol'].includes(item.kind) && next.phase !== 'done') {
      if (item.topic !== 'remain' && !rest.items.some((x) => x.kind === 'open'))
        rest.items = [...rest.items, REMAIN]
      return go('Dạ, cháu mừng vì bác thấy đỡ hơn.')
    }
    // Số đo và câu trả lời ổn cho câu hỏi theo bệnh nền thì hỏi tiếp, không kết thúc sớm.
    const bp = facts.find((f) => f.topic === 'bp')
    if (bp && next.phase === 'ask') return go(`Dạ, cháu đã ghi lại ${low(bp.text)}.`)
    if (next.phase === 'done') return go(item.kind === 'open' ? '' : 'Dạ, cháu ghi nhận ạ.')
    if (['symptom', 'medicine'].includes(item.kind) && !state.tries)
      return {
        phase: 'ask',
        reply: 'Cháu chưa nghe rõ ý bác. ' + up(item.recall.replace(/^Dạ, /, '')),
        recall: item.recall,
        suggestions: SUGGEST[item.kind],
        plan: { ...state, tries: 1 },
      }
    return next
  }

  // Tóm tắt được viết lại sau mỗi lượt, nên cuộc gọi đứt giữa chừng vẫn có bản cuối.
  function summarize(call, now) {
    const known = all(
      `SELECT l.*,m.kind,m.topic FROM memory_log l JOIN patient_memory m ON m.id=l.memory
       WHERE l.callId=? AND l.person=? AND l.action!='edit' ORDER BY l.id`,
      call.id,
      call.person,
    )
    const latest = new Map(known.map((r) => [r.memory, r]))
    const items = [...latest.values()].map((r) => ({
      kind: r.kind,
      topic: r.topic,
      text: r.text,
      status: r.status,
      quote: r.quote,
      turn: r.turn,
      at: r.at,
    }))
    const asked = call.turns.findLast((t) => t.plan)?.plan.asked || []
    const word = { open: 'chưa giải quyết', improving: 'đã đỡ', resolved: 'đã hết' }
    const text =
      items
        .map((r) =>
          r.kind === 'symptom'
            ? `${r.text}: ${word[r.status]}`
            : r.kind === 'instruction'
              ? `Trả lời chỉ dẫn “${r.text}”: ${r.quote.replace(/[.!]+$/, '')}`
              : r.text,
        )
        .join('. ') || 'Không ghi nhận điều gì mới cần theo dõi'
    run(
      `INSERT INTO call_summaries(callId,person,at,text,items,asked) VALUES(?,?,?,?,?,?)
       ON CONFLICT(callId) DO UPDATE SET at=excluded.at,text=excluded.text,items=excluded.items,asked=excluded.asked`,
      call.id,
      call.person,
      now,
      text + '.',
      JSON.stringify(items),
      JSON.stringify(asked),
    )
  }

  const addressChoice = (person) => find(person, 'address')?.text || ''

  // Bác sĩ thêm, sửa hoặc bỏ điều AI ghi nhớ. Trả về null khi dữ liệu đã đổi hoặc không thuộc hồ sơ.
  function edit(person, data, now, actor) {
    const text = typeof data.text === 'string' ? data.text.trim().replace(/\s+/g, ' ') : ''
    if (data.action === 'add') {
      const row = {
        kind: data.kind,
        topic: data.kind + ':' + crypto.randomUUID().slice(0, 8),
        text,
        status: data.kind === 'note' ? 'noted' : 'open',
        source: 'doctor',
        actor,
      }
      return insert(person, now, row)
    }
    if (data.action === 'address') {
      const old = find(person, 'address')
      const row = {
        kind: 'address',
        topic: 'address',
        text,
        status: 'noted',
        source: 'doctor',
        actor,
      }
      if (!old) return insert(person, now, row)
      run('UPDATE patient_memory SET text=?,updated=?,actor=? WHERE id=?', text, now, actor, old.id)
      log(old.id, person, now, 'edit', row)
      return old.id
    }
    const old = one(
      'SELECT * FROM patient_memory WHERE id=? AND person=? AND active=1',
      data.id,
      person,
    )
    if (!old || old.updated !== data.updated) return null
    const remove = data.action === 'remove'
    const row = { status: data.status || old.status, text: text || old.text, actor }
    run(
      'UPDATE patient_memory SET text=?,status=?,updated=?,actor=?,active=? WHERE id=?',
      row.text,
      row.status,
      // Giữ thời điểm người bệnh kể nếu chỉ sửa cách gọi, để câu “hôm qua” vẫn đúng.
      row.status === old.status && !remove ? old.updated + 1 : now,
      actor,
      remove ? 0 : 1,
      old.id,
    )
    log(old.id, person, now, remove ? 'remove' : 'edit', row)
    return old.id
  }

  return { plan, ask, follow, learn, summarize, protocolItem, addressChoice, edit }
}

// Trí nhớ của một hồ sơ kèm nguồn, chỉ dùng cho màn hình bác sĩ.
export function readMemory(all, person) {
  const history = Map.groupBy(
    all('SELECT * FROM memory_log WHERE person=? ORDER BY id DESC LIMIT 200', person),
    (r) => r.memory,
  )
  const items = all(
    'SELECT * FROM patient_memory WHERE person=? AND active=1 ORDER BY updated DESC,id DESC',
    person,
  ).map((r) => ({ ...r, history: history.get(r.id) || [] }))
  return {
    address: items.find((r) => r.kind === 'address')?.text || '',
    items: items.filter((r) => r.kind !== 'address'),
    calls: all(
      'SELECT * FROM call_summaries WHERE person=? ORDER BY callId DESC LIMIT 10',
      person,
    ).map((r) => ({ ...r, items: JSON.parse(r.items), asked: JSON.parse(r.asked) })),
  }
}
