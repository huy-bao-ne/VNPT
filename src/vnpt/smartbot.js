// Tích hợp VNPT SmartBot (https://assistant-stream.vnpt.vn/v1/conversation):
// Luôn che danh tính G3 trước khi gửi câu thoại ra ngoài và giữ nguyên lớp rào an toàn S2/A2.
import { fault, bytes, refusal, REFUSED } from '../voice.js'
import { redact } from '../safety.js'
import { createGuard, deadline } from './guard.js'

const DEFAULT_URL = 'https://assistant-stream.vnpt.vn/v1/conversation'

function parseSmartBotBody(text) {
  let frames
  try {
    frames = [JSON.parse(text)].flat()
  } catch {
    frames = text.split(/\r?\n/).flatMap((line) => {
      const raw = line.replace(/^data:\s*/, '').trim()
      if (!raw.startsWith('{')) return []
      try {
        return [JSON.parse(raw)]
      } catch {
        return []
      }
    })
  }
  let reply = '',
    intent = null
  for (const frame of frames) {
    if (
      !frame ||
      (/^IDG-/.test(frame.message) && !['IDG-00000200', 'IDG-00000000'].includes(frame.message))
    )
      continue
    const obj = frame.object ?? frame
    const sb = obj.sb
    if (Number(sb?.card_data_info?.status) === 1) continue
    const name = sb?.intent_name ?? obj.intent
    if (typeof name === 'string' && name.trim()) intent = name.trim().slice(0, 100)
    const part = Array.isArray(sb?.card_data)
      ? sb.card_data
          .map((c) => c?.text)
          .filter((t) => typeof t === 'string')
          .join('\n')
      : (obj.text ?? obj.reply)
    if (typeof part === 'string' && part.trim()) reply = part.trim().slice(0, 5000)
  }
  if (!reply && !intent)
    throw fault(502, 'SmartBot chưa trả về câu trả lời hoặc ý định hoàn chỉnh.')
  return { reply, intent }
}

export function createVnptSmartBot(env = {}, request = fetch) {
  const id = env.VNPT_SMARTBOT_TOKEN_ID?.trim()
  const key = env.VNPT_SMARTBOT_TOKEN_KEY?.trim()
  const token = env.VNPT_SMARTBOT_ACCESS_TOKEN?.trim().replace(/^Bearer(?:\s+|$)/i, '')
  const configured = Boolean(id && key && token)
  const defaultBotId = env.VNPT_SMARTBOT_BOT_ID?.trim() || ''
  const endpoint = env.VNPT_SMARTBOT_URL?.trim() || DEFAULT_URL

  const guard = createGuard('smartbot')
  async function converse({
    text,
    senderId = crypto.randomUUID(),
    botId,
    person,
    timeoutMs = 10000,
    force = false,
  }) {
    if (!configured) throw fault(503, 'Chưa cấu hình đầy đủ 3 khóa VNPT SmartBot trong .env.')
    const activeBotId = (typeof botId === 'string' ? botId.trim() : '') || defaultBotId
    if (!activeBotId)
      throw fault(
        422,
        'Cần nhập Bot ID (tạo trên cổng VNPT SmartBot hoặc đặt VNPT_SMARTBOT_BOT_ID trong .env).',
      )
    const cleanText = String(text || '').trim()
    if (!cleanText || cleanText.length > 500) throw fault(400, 'Nội dung hội thoại không hợp lệ.')
    // Luôn chạy G3 che họ tên, địa chỉ, SĐT trước khi gửi lên SmartBot
    const scrubbed = redact(cleanText, person || { name: '', med: '' })
    const t0 = Date.now()
    // Cả hai lần thử chung một hạn chờ, nên thử lại không làm lượt nói dài thêm.
    const signal = deadline(timeoutMs)
    const parsed = await guard.call(() => ask(scrubbed, senderId, activeBotId, signal), { force })
    return {
      ok: true,
      mode: 'vnpt_smartbot_live',
      ms: Date.now() - t0,
      redactedText: scrubbed,
      reply: parsed.reply || 'Chỉ nhận được nhãn ý định.',
      intent: parsed.intent,
    }
  }
  async function ask(scrubbed, senderId, activeBotId, signal) {
    const response = await request(endpoint, {
      method: 'POST',
      redirect: 'error',
      signal,
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
        'Token-id': id,
        'Token-key': key,
        Authorization: 'Bearer ' + token,
      },
      body: JSON.stringify({
        bot_id: activeBotId,
        sender_id: String(senderId).slice(0, 64),
        session_id: crypto.randomUUID(),
        text: scrubbed,
        input_channel: 'livechat',
        metadata: { source: 'CareLoop-VNPT', redacted: true },
      }),
    })

    if (!response.ok) {
      const code = await refusal(response)
      if (code === 'auth')
        throw fault(
          502,
          'VNPT SmartBot từ chối xác thực. Kiểm tra bộ khóa hoặc quyền Bot ID.',
          code,
        )
      throw fault(
        502,
        REFUSED[code] || `VNPT SmartBot trả lỗi HTTP ${response.status}. Kiểm tra lại Bot ID.`,
        code,
      )
    }
    const body = await bytes(response, 512 * 1024).catch(() => {
      throw fault(502, 'Phản hồi SmartBot bị gián đoạn hoặc vượt giới hạn.')
    })
    return parseSmartBotBody(body.toString())
  }

  return {
    configured,
    hasBotId: Boolean(defaultBotId),
    endpoint,
    converse,
    guard: guard.info,
  }
}
