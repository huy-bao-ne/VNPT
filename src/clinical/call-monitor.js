import { contactState } from './continuity.js'
import { inspect, normalize, urgentIssue } from '../dialogue.js'
import { GUESSED } from './answers.js'
import { active } from './phases.js'
import { caseCode, caseWriter } from './cases.js'

const minute = 60000

// Các ngưỡng của bản thử, chưa được thẩm định. Quản trị viên đổi được trong Ca trực & Đầu số.
export const MONITOR_SETTINGS = {
  silenceAskSec: [10, 5, 60, 'Cuộc gọi thường: hỏi lại sau khi im lặng'],
  silenceUrgentSec: [5, 3, 30, 'Sau dấu hiệu nguy hiểm: hỏi lại sau khi im lặng'],
  silenceConfirmSec: [8, 4, 30, 'Chờ trả lời sau mỗi lần hỏi lại'],
  tapAskSec: [45, 15, 300, 'Không dùng micro: hỏi lại sau khi không chạm màn hình'],
  offlineSec: [15, 8, 60, 'Coi là mất kết nối khi không còn tín hiệu'],
  callbackUrgentSec: [10, 5, 120, 'Ca khẩn: tự gọi lại sau'],
  callbackDelaySec: [120, 30, 3600, 'Cuộc gọi thường: tự gọi lại sau'],
  callbackRingSec: [30, 15, 90, 'Thời gian đổ chuông mỗi lần gọi lại'],
  callbackMax: [3, 1, 5, 'Số lần tự gọi lại tối đa'],
}
export function monitorSettings(rows) {
  const saved = new Map(rows.map((r) => [r.key, Number(r.value)]))
  return Object.fromEntries(
    Object.entries(MONITOR_SETTINGS).map(([key, [value, min, max]]) => {
      const v = saved.get(key)
      return [key, v >= min && v <= max ? v : value]
    }),
  )
}

export const CHECK_PROMPT = 'Bác ơi, bác còn nghe cháu nói không ạ?'
// Im lặng chỉ cho biết mất liên lạc, không bao giờ là bằng chứng người bệnh ngất.
export const REASONS = {
  silence: 'im lặng sau khi AI hỏi lại',
  offline: 'mất kết nối Internet hoặc trang gọi đã đóng',
  mic: 'micro không hoạt động nên không nghe được',
}
const MIC = {
  on: 'Micro hoạt động',
  unused: 'Không dùng micro, trả lời bằng nút bấm',
  denied: 'Trình duyệt chưa được cấp quyền dùng micro',
  missing: 'Không tìm thấy micro',
  muted: 'Micro đang bị tắt tiếng',
  lost: 'Micro bị ngắt giữa cuộc gọi',
}
export const micLabel = (mic) => MIC[mic] || 'Chưa rõ'
const micBroken = (mic) => ['denied', 'missing', 'muted', 'lost'].includes(mic)
const KINDS = ['beat', 'ask', 'cut', 'heard', 'lost', 'gap', 'hangup', 'late']

// “Còn nghe cháu ơi” chỉ xác nhận còn liên lạc, không phải câu trả lời cho câu hỏi sức khỏe trước đó.
const PRESENT = new Set(
  'alo a lo co con van nghe day u uh um da vang roi bac toi chau oi ro em co chu dang o noi di nhe'.split(
    ' ',
  ),
)
export function onlyPresence(text) {
  const line = normalize(text || '')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .trim()
  if (!line) return true
  if (/^(?:bac |toi |chau )?(?:khong|chua) nghe (?:ro|thay|duoc)/.test(line)) return true
  return line.split(/\s+/).every((word) => PRESENT.has(word))
}

// Câu cuối người bệnh nói trong cuộc gọi, bỏ phần xác minh đã ẩn.
export const lastWords = (turns) =>
  turns.filter((t) => t.by === 'user' && !t.text.includes('[Đã ẩn')).at(-1)?.text || ''

const clip = (text) => (typeof text === 'string' ? text.trim().slice(0, 500) : '')

// Theo dõi cuộc gọi đang mở trên web và hàng đợi gọi lại.
// Mọi hàm ở đây chạy trong giao dịch của nơi gọi, dùng chung cho máy chủ và tiến trình cảnh báo.
export function callMonitor(db) {
  const run = (sql, ...args) => db.prepare(sql).run(...args)
  const one = (sql, ...args) => db.prepare(sql).get(...args)
  const all = (sql, ...args) => db.prepare(sql).all(...args)
  const cases = caseWriter(db)

  const settings = () => monitorSettings(all('SELECT key,value FROM clinical_config'))
  const watchOf = (callId) => one('SELECT * FROM call_watch WHERE callId=?', callId)
  const callOf = (id) => {
    const c = one('SELECT * FROM calls WHERE id=?', id)
    return c && { ...c, turns: JSON.parse(c.turns) }
  }
  const caseOf = (callId) =>
    one('SELECT * FROM cases WHERE callId=?', callId) ||
    one('SELECT c.* FROM case_calls l JOIN cases c ON c.id=l.caseId WHERE l.callId=?', callId)
  // Ca khẩn đã mở nhưng vẫn giữ máy với người bệnh.
  const heldCase = (call) => {
    const c = call.phase === 'case' && caseOf(call.id)
    return c && c.priority === 0 && c.status !== 'closed' ? c : null
  }
  const probing = (call) => call.phase === 'clarify' && Boolean(call.turns.at(-1)?.probe)
  // Ca nặng nhất đang mở của người này, vì mất liên lạc khi còn ca mở là chuyện đáng lo hơn.
  const worstCase = (person) =>
    one(
      "SELECT * FROM cases WHERE person=? AND status!='closed' AND priority<=1 ORDER BY priority,id DESC LIMIT 1",
      person,
    )
  const openCallback = (person) =>
    one("SELECT * FROM callbacks WHERE person=? AND status IN ('queued','ringing')", person)

  function log(w, now, kind, note) {
    run(
      'INSERT INTO call_log(callId,person,caseId,at,kind,note) VALUES(?,?,?,?,?,?)',
      w.callId,
      w.person,
      w.caseId ?? null,
      now,
      kind,
      note,
    )
    if (w.caseId) cases.event(w.caseId, now, 'call_' + kind, note)
  }
  const setWatch = (callId, values) => {
    const keys = Object.keys(values)
    run(
      `UPDATE call_watch SET ${keys.map((k) => k + '=?').join(',')} WHERE callId=?`,
      ...Object.values(values),
      callId,
    )
  }

  // ── Hàng đợi gọi lại ──
  function queueCallback({ person, callId, caseId = null, reason, urgent }, now) {
    const s = settings()
    const due = now + (urgent ? s.callbackUrgentSec : s.callbackDelaySec) * 1000
    const c = openCallback(person)
    if (!c)
      run(
        `INSERT INTO callbacks(person,callId,caseId,reason,urgent,status,attempts,due,created,updated)
         VALUES(?,?,?,?,?,'queued',0,?,?,?)`,
        person,
        callId,
        caseId,
        reason,
        urgent ? 1 : 0,
        due,
        now,
        now,
      )
    else if (c.status === 'ringing') retry({ ...c, caseId: c.caseId ?? caseId }, now, reason)
    else
      run(
        'UPDATE callbacks SET urgent=?,due=?,caseId=COALESCE(caseId,?),updated=? WHERE id=?',
        urgent ? 1 : c.urgent,
        Math.min(due, c.due),
        caseId,
        now,
        c.id,
      )
  }
  const logCallback = (c, now, kind, note) =>
    log({ callId: c.ring || c.callId, person: c.person, caseId: c.caseId }, now, kind, note)

  function retry(c, now, reason) {
    const s = settings()
    if (c.attempts < s.callbackMax) {
      const wait = c.urgent ? 60000 : 15 * minute
      run(
        "UPDATE callbacks SET status='queued',ring=NULL,due=?,caseId=?,updated=? WHERE id=?",
        now + wait,
        c.caseId ?? null,
        now,
        c.id,
      )
      logCallback(
        c,
        now,
        'missed',
        `Gọi lại lần ${c.attempts} chưa được: ${reason}. Thử lại sau ${Math.round(wait / minute)} phút.`,
      )
      return
    }
    const last = callOf(c.ring || c.callId)
    const caseId =
      c.caseId ||
      cases.report({
        person: c.person,
        callId: null,
        now,
        issue: 'Không liên lạc được nhiều lần',
        quote: `Đã tự gọi lại ${c.attempts} lần sau cuộc gọi #${c.callId} bị gián đoạn.`,
        priority: 1,
        detail: 'Lời cuối ghi nhận: ' + (lastWords(last.turns) || 'chưa có'),
        source: 'Hệ thống mở ca vì gọi lại không thành công',
      }).id
    run("UPDATE callbacks SET status='failed',caseId=?,updated=? WHERE id=?", caseId, now, c.id)
    logCallback(
      { ...c, caseId },
      now,
      'callback_failed',
      `Đã tự gọi lại ${c.attempts} lần chưa liên lạc được. Cần bác sĩ liên hệ trực tiếp.`,
    )
    cases.enqueue(now, 'callback.failed', caseId, { attempts: c.attempts })
  }

  // Kết thúc lượt gọi lại. Cuộc gọi đang đổ chuông mà chưa ai nghe thì dừng theo.
  function closeCallback(person, now, status, note) {
    const c = openCallback(person)
    if (!c) return
    if (c.ring)
      run("UPDATE calls SET phase='ended' WHERE id=? AND phase='verify' AND failures=0", c.ring)
    run('UPDATE callbacks SET status=?,updated=? WHERE id=?', status, now, c.id)
    logCallback(c, now, status === 'done' ? 'reached' : 'callback_off', note)
  }

  function ring(c, now) {
    const greeting =
      'Cháu là trợ lý AI CareLoop, cháu gọi lại vì cuộc gọi vừa rồi bị gián đoạn. Nếu đang nguy cấp, bác bấm phím 5 hoặc gọi ngay 115. Bác cho cháu xin năm sinh để xác minh nhé.'
    const id = run(
      'INSERT INTO calls(person,created,phase,turns,parent) VALUES(?,?,?,?,NULL)',
      c.person,
      now,
      'verify',
      JSON.stringify([{ by: 'bot', text: greeting, callback: c.id }]),
    ).lastInsertRowid
    run(
      "UPDATE callbacks SET status='ringing',ring=?,attempts=attempts+1,updated=? WHERE id=?",
      id,
      now,
      c.id,
    )
    logCallback(
      { ...c, ring: id },
      now,
      'callback',
      `Tự động gọi lại lần ${c.attempts + 1} (mô phỏng trên web), đang đổ chuông.`,
    )
  }

  // ── Mất liên lạc ──
  // SmartBot đoán ý, trợ lý đang chờ người bệnh xác nhận mà cuộc gọi dừng: lời đó chưa ai hiểu chắc
  // nên phải tới bác sĩ, không được mất theo cuộc gọi.
  function unconfirmed(call, now) {
    const last = call.turns.at(-1)
    const recent = call.turns.slice(-2 * (last.again || 1))
    // Luật nghe thấy điều đáng lo nhưng chưa rõ, đang hỏi lại mà cuộc gọi dừng thì cũng phải báo.
    const doubting = call.phase === 'clarify' && !caseOf(call.id)
    const guessed =
      call.phase === 'ask' &&
      (last.check || last.choice) &&
      recent.some((t) => GUESSED.has(t.decision?.source))
    if (!doubting && !guessed) return null
    const { id } = cases.report({
      person: call.person,
      callId: call.id,
      now,
      issue: 'Cần kiểm tra lời kể',
      quote: recent
        .filter((t) => t.by === 'user')
        .map((t) => t.text)
        .join(' · ')
        .slice(0, 500),
      priority: 1,
      detail: 'Cuộc gọi dừng trước khi người bệnh xác nhận ý này.',
    })
    return one('SELECT * FROM cases WHERE id=?', id)
  }

  // Vừa hỏi người bệnh có đang cần giúp khẩn không mà không ai trả lời: nâng ca lên khẩn.
  function unanswered(call, now) {
    const open = probing(call) && caseOf(call.id)
    if (!open || open.status === 'closed') return null
    if (open.priority !== 0)
      cases.raise(open, now, 'Mất phản hồi ngay sau khi hỏi có cần giúp khẩn cấp không.', {
        callId: call.id,
      })
    return one('SELECT * FROM cases WHERE id=?', open.id)
  }

  function interrupted(w, call, reason, now) {
    const held = heldCase(call)
    if (!held && !active.includes(call.phase)) return
    const cause = reason === 'silence' && micBroken(w.mic) ? 'mic' : reason
    const words = w.words || lastWords(call.turns)
    let found = held || unanswered(call, now) || unconfirmed(call, now) || worstCase(call.person)
    // Đang hỏi dở triệu chứng thì cần bác sĩ xem, không chỉ gọi lại.
    if (!found && call.phase === 'follow') {
      const { id } = cases.report({
        person: call.person,
        callId: call.id,
        now,
        issue: 'Mất phản hồi khi hỏi thêm triệu chứng',
        quote: words || 'Chưa ghi nhận lời kể.',
        priority: 1,
        detail: 'Cuộc gọi dừng khi đang hỏi về triệu chứng: ' + REASONS[cause],
      })
      found = one('SELECT * FROM cases WHERE id=?', id)
    }
    if (!held)
      run(
        'UPDATE calls SET phase=? WHERE id=?',
        caseOf(call.id)?.status === 'new' ? 'case' : 'dropped',
        call.id,
      )
    const next = { ...w, caseId: found?.id ?? w.caseId }
    setWatch(call.id, {
      status: 'lost',
      reason: cause,
      lost: now,
      words,
      caseId: next.caseId ?? null,
    })
    log(
      next,
      now,
      'lost',
      `Mất phản hồi: ${REASONS[cause]}. Chưa rõ nguyên nhân, không kết luận người bệnh ngất.`,
    )
    if (found) cases.enqueue(now, 'call.lost', found.id, { callId: call.id, cause: REASONS[cause] })
    queueCallback(
      {
        person: call.person,
        callId: call.id,
        caseId: found?.id,
        reason: cause,
        urgent: found?.priority === 0,
      },
      now,
    )
    run('UPDATE risk_state SET checked=0 WHERE person=?', call.person)
  }

  function finish(w, now, reason, note) {
    setWatch(w.callId, { status: 'ended', reason })
    if (note) log(w, now, 'hangup', note)
  }
  function heard(w, now, note) {
    if (!['asking', 'lost'].includes(w.status)) return
    setWatch(w.callId, { status: 'live', asked: null })
    log(w, now, 'back', note)
    if (w.status === 'lost') closeCallback(w.person, now, 'done', 'Người bệnh đã lên tiếng lại.')
  }

  // Tín hiệu trình duyệt gửi về: nhịp kết nối, tình trạng micro và im lặng.
  function signal(id, data, now) {
    const call = callOf(id)
    if (!call) throw Object.assign(Error('Không tìm thấy cuộc gọi.'), { status: 404 })
    if (!KINDS.includes(data?.kind))
      throw Object.assign(Error('Tín hiệu cuộc gọi không hợp lệ.'), { status: 400 })
    const held = heldCase(call)
    let w = watchOf(id)
    // Ngữ cảnh: đang có ca khẩn hoặc nguy cơ cao từ trước thì trang gọi hỏi lại sớm hơn.
    const answer = () => ({
      status: watchOf(id)?.status || 'ended',
      contactState: contactState(
        watchOf(id),
        Boolean(held || probing(call) || caseOf(id)?.priority === 0),
      ),
      phase: callOf(id).phase,
      caseId: caseOf(id)?.id ?? null,
      sensitive: Boolean(
        held ||
        probing(call) ||
        worstCase(call.person)?.priority === 0 ||
        ['act', 'urgent'].includes(
          one('SELECT level FROM risk_state WHERE person=?', call.person)?.level,
        ),
      ),
    })
    // Bản gửi lại của tín hiệu đã nhận, do phản hồi trước bị mất giữa đường.
    const key = typeof data.key === 'string' ? data.key.slice(0, 40) : ''
    if (key && one('SELECT 1 AS x FROM call_keys WHERE key=?', key)) {
      if (w) setWatch(id, { seen: now })
      return answer()
    }
    if (key) run('INSERT INTO call_keys(key,callId,at) VALUES(?,?,?)', key, id, now)
    if (data.kind === 'late') return { ...answer(), ...lateWords(call, clip(data.words), now) }
    if (!held && !active.includes(call.phase)) {
      if (w && !['ended', 'lost'].includes(w.status)) finish(w, now, 'finished')
      return { ...answer(), status: 'ended' }
    }
    if (w?.status === 'ended') return answer()
    const mic = Object.hasOwn(MIC, data.mic) ? data.mic : w?.mic || 'unused'
    const caseId =
      held?.id ??
      call.parent ??
      (call.turns[0].callback
        ? one('SELECT caseId FROM callbacks WHERE id=?', call.turns[0].callback)?.caseId
        : null) ??
      null
    if (!w) {
      run(
        'INSERT INTO call_watch(callId,person,caseId,status,mic,started,seen) VALUES(?,?,?,?,?,?,?)',
        id,
        call.person,
        caseId,
        'live',
        'unused',
        now,
        now,
      )
      // Người bệnh đã chuyển sang cuộc gọi này, nên thôi chờ tín hiệu của cuộc gọi trước.
      run(
        "UPDATE call_watch SET status='ended',reason='replaced' WHERE person=? AND callId!=? AND status IN ('live','asking')",
        call.person,
        id,
      )
      w = watchOf(id)
    }
    const before = w
    w = { ...w, mic, caseId: caseId ?? w.caseId }
    setWatch(id, { seen: now, mic, caseId: w.caseId ?? null })
    if (mic !== before.mic && (micBroken(mic) || micBroken(before.mic))) {
      log(
        w,
        now,
        'mic',
        micBroken(mic) ? 'Lỗi thiết bị: ' + micLabel(mic) : micLabel(mic) + ' trở lại',
      )
      if (held && micBroken(mic))
        cases.enqueue(now, 'call.mic', held.id, { callId: id, mic: micLabel(mic) })
    }
    // Có mạng lại chưa có nghĩa người bệnh trả lời được, nên vẫn giữ lịch gọi lại.
    if (w.status === 'lost' && w.reason === 'offline') {
      setWatch(id, { status: 'live', reason: null, asked: null })
      log(w, now, 'online', 'Kết nối trở lại, đang chờ người bệnh lên tiếng.')
      w = watchOf(id)
    }
    if (data.kind === 'gap' && data.seconds > 0)
      log(
        w,
        now,
        'gap',
        `Kết nối gián đoạn ${Math.min(Math.round(data.seconds), 3600)} giây rồi có lại.`,
      )
    else if (data.kind === 'ask' || data.kind === 'cut') {
      if (w.status === 'lost' && data.kind === 'ask') return answer()
      if (w.status === 'lost') heard(w, now, 'Người bệnh đã phản hồi lại.')
      const words = data.kind === 'cut' ? clip(data.words) : ''
      setWatch(id, { status: 'asking', asked: now, ...(words ? { words } : {}) })
      log(
        w,
        now,
        'ask',
        `${data.kind === 'cut' ? 'Đang nói thì ngừng đột ngột' : 'Người bệnh im lặng'}. AI hỏi: “${CHECK_PROMPT}”${data.resent === true ? ' (báo muộn vì mạng gián đoạn)' : ''}`,
      )
    } else if (data.kind === 'heard') heard(w, now, 'Người bệnh đã phản hồi lại.')
    else if (data.kind === 'lost' && w.status === 'asking') interrupted(w, call, 'silence', now)
    else if (data.kind === 'hangup' && held)
      finish(w, now, 'hangup', 'Người bệnh chủ động gác máy. Ca khẩn vẫn mở, chờ bác sĩ xử lý.')
    return answer()
  }

  // Câu nói chưa gửi được lúc mất mạng. Dấu hiệu khẩn vẫn phải thành ca dù cuộc gọi đã bị đóng.
  function lateWords(call, words, now) {
    if (!words) return {}
    const w = watchOf(call.id) || { callId: call.id, person: call.person }
    const save = (caseId) =>
      log({ ...w, caseId }, now, 'late', `Lời gửi muộn do mất mạng: “${words}”`)
    if (inspect(words).risk !== 'urgent') {
      save(caseOf(call.id)?.id ?? w.caseId)
      return {}
    }
    const { id } = cases.report({
      person: call.person,
      callId: call.id,
      now,
      issue: urgentIssue(words),
      quote: words,
      priority: 0,
      detail: 'Câu này đến muộn vì mất kết nối.',
      urgentAgain: true,
    })
    save(id)
    run("UPDATE calls SET phase='case' WHERE id=? AND phase IN ('dropped','ended')", call.id)
    queueCallback(
      { person: call.person, callId: call.id, caseId: id, reason: 'offline', urgent: true },
      now,
    )
    run('UPDATE risk_state SET checked=0 WHERE person=?', call.person)
    return { caseId: id, priority: 0 }
  }

  // Người bệnh nói thêm khi đang giữ máy. Chỉ ghi lại cho bác sĩ, không hạ hay đóng ca khẩn.
  function holdTurn(id, text, now) {
    const call = callOf(id)
    const held = call && heldCase(call)
    const w = watchOf(id)
    text = clip(text)
    if (!held || !text || w?.status === 'ended' || call.turns.length > 80)
      throw Object.assign(Error('Cuộc gọi khẩn này đã kết thúc.'), { status: 409 })
    if (w) heard(w, now, 'Người bệnh đã phản hồi lại.')
    const urgent = inspect(text).risk === 'urgent'
    call.turns.push(
      { by: 'user', text },
      {
        by: 'bot',
        text: urgent
          ? 'Cháu đã báo thêm cho bác sĩ trực. Bác hoặc người bên cạnh gọi ngay 115 nhé. Cháu vẫn giữ máy với bác ạ.'
          : 'Dạ cháu nghe rồi, cháu đã ghi lại cho bác sĩ. Cháu vẫn giữ máy với bác. Nếu nặng hơn, bác gọi ngay 115 ạ.',
      },
    )
    run('UPDATE calls SET turns=? WHERE id=?', JSON.stringify(call.turns), id)
    if (w) setWatch(id, { words: text, seen: now })
    cases.event(held.id, now, 'call_words', `Người bệnh nói thêm: “${text}”`)
    return { ...callOf(id), caseId: held.id, priority: 0 }
  }

  // ── Các mốc của cuộc gọi do store gọi vào ──
  function answered(call, phase, now) {
    const w = watchOf(call.id)
    if (w) heard(w, now, 'Người bệnh đã phản hồi lại.')
    if (call.phase !== 'verify') return
    if (phase === 'failed') {
      if (call.turns[0].callback) missed(call, now, 'chưa gặp đúng người đã đăng ký')
    } else if (phase !== 'verify')
      closeCallback(call.person, now, 'done', `Đã liên lạc lại được qua cuộc gọi #${call.id}.`)
  }
  function missed(call, now, reason) {
    const c = one("SELECT * FROM callbacks WHERE ring=? AND status='ringing'", call.id)
    if (c) retry(c, now, reason)
  }
  function hungUp(call, now) {
    unconfirmed(call, now)
    const w = watchOf(call.id)
    if (w && w.status !== 'ended') {
      const found = worstCase(call.person)
      finish(
        { ...w, caseId: found?.id ?? w.caseId },
        now,
        'hangup',
        'Người bệnh chủ động gác máy.' + (found ? ` ${caseCode(found.id)} vẫn mở.` : ''),
      )
    }
    if (call.turns[0].callback) missed(call, now, 'người bệnh từ chối hoặc gác máy')
  }
  // Có người chủ động gọi thì dừng cuộc tự gọi lại đang đổ chuông để không bận máy.
  function makeWay(person, now) {
    const c = openCallback(person)
    if (c?.status !== 'ringing') return
    const call = callOf(c.ring)
    if (call.phase !== 'verify' || call.turns.length > 1 || watchOf(call.id)) return
    run("UPDATE calls SET phase='ended' WHERE id=?", call.id)
    run(
      "UPDATE callbacks SET status='queued',ring=NULL,due=?,updated=? WHERE id=?",
      now + minute,
      now,
      c.id,
    )
  }
  const caseClosed = (id, now) => {
    const c = one("SELECT * FROM callbacks WHERE caseId=? AND status IN ('queued','ringing')", id)
    if (c) closeCallback(c.person, now, 'cancelled', 'Ca đã đóng, dừng gọi lại.')
  }

  // Chạy mỗi giây trên máy chủ, nên vẫn phát hiện được khi trình duyệt tắt hẳn hoặc rớt mạng.
  function sweep(now) {
    run('DELETE FROM call_keys WHERE at<?', now - 60 * minute)
    const s = settings()
    for (const w of all(
      `SELECT * FROM call_watch WHERE status IN ('live','asking') AND (seen<? OR (status='asking' AND asked<?)) LIMIT 50`,
      now - s.offlineSec * 1000,
      now - (s.silenceConfirmSec * 2 + 15) * 1000,
    )) {
      const call = callOf(w.callId)
      if (!heldCase(call) && !active.includes(call.phase)) finish(w, now, 'finished')
      else interrupted(w, call, w.seen < now - s.offlineSec * 1000 ? 'offline' : 'silence', now)
    }
    const busy = `EXISTS (SELECT 1 FROM calls c WHERE c.person=b.person
      AND c.phase IN (${active.map((p) => `'${p}'`).join(',')}))`
    for (const c of all(
      `SELECT * FROM callbacks b WHERE status='queued' AND due<=? AND NOT ${busy} ORDER BY urgent DESC,due LIMIT 20`,
      now,
    ))
      ring(c, now)
    for (const c of all(
      `SELECT b.* FROM callbacks b JOIN calls c ON c.id=b.ring
       WHERE b.status='ringing' AND c.phase='verify' AND c.created<?
       AND NOT EXISTS (SELECT 1 FROM call_watch w WHERE w.callId=c.id) LIMIT 20`,
      now - s.callbackRingSec * 1000,
    )) {
      if (callOf(c.ring).turns.length > 1) continue
      run("UPDATE calls SET phase='missed' WHERE id=?", c.ring)
      retry(c, now, 'không bắt máy')
    }
  }

  return {
    signal,
    holdTurn,
    sweep,
    answered,
    missed,
    hungUp,
    makeWay,
    caseClosed,
    watchOf,
    finish,
  }
}
