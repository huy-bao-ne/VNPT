// Tích hợp VNPT SmartBot (https://assistant-stream.vnpt.vn/v1/conversation):
// Luôn che danh tính G3 trước khi gửi câu thoại ra ngoài và giữ nguyên lớp rào an toàn S2/A2.
import { fault } from '../voice.js'
import { redact } from '../safety.js'

const DEFAULT_URL = 'https://assistant-stream.vnpt.vn/v1/conversation'

function parseSmartBotBody(text) {
  const trimmed = String(text || '').trim()
  if (!trimmed) return { reply: '', raw: null }
  // Hỗ trợ cả JSON chuẩn và luồng SSE ("data: {...}") của assistant-stream.vnpt.vn
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      const json = JSON.parse(trimmed)
      const obj = json.object || json
      const reply =
        obj?.sb?.card_data
          ?.map((c) => c.text)
          .filter(Boolean)
          .join('\n') ||
        obj?.text ||
        obj?.reply ||
        obj?.message ||
        ''
      return { reply, intent: obj?.sb?.intent_name || obj?.intent || null, raw: json }
    } catch {}
  }
  const lines = trimmed
    .split(/\r?\n/)
    .filter((l) => l.startsWith('data:'))
    .map((l) => l.slice(5).trim())
    .filter((l) => l && l !== '[DONE]')
  const parts = []
  let intent = null
  for (const line of lines) {
    try {
      const chunk = JSON.parse(line)
      const obj = chunk.object || chunk
      if (obj?.sb?.intent_name) intent = obj.sb.intent_name
      const cards = obj?.sb?.card_data?.map((c) => c.text).filter(Boolean)
      if (cards?.length) parts.push(...cards)
      else if (typeof obj?.text === 'string' && obj.text) parts.push(obj.text)
    } catch {}
  }
  return {
    reply: parts.join('\n').trim(),
    intent,
    raw: lines.length ? { chunks: lines.length } : null,
  }
}

export function createVnptSmartBot(env = {}, request = fetch) {
  const id = env.VNPT_SMARTBOT_TOKEN_ID?.trim()
  const key = env.VNPT_SMARTBOT_TOKEN_KEY?.trim()
  const token = env.VNPT_SMARTBOT_ACCESS_TOKEN?.trim().replace(/^Bearer(?:\s+|$)/i, '')
  const configured = Boolean(id && key && token)
  const defaultBotId = env.VNPT_SMARTBOT_BOT_ID?.trim() || ''
  const endpoint = env.VNPT_SMARTBOT_URL?.trim() || DEFAULT_URL

  async function converse({ text, senderId = 'careloop-tester', botId, person }) {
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
    const response = await request(endpoint, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
      headers: {
        'Content-Type': 'application/json',
        'Token-id': id,
        'Token-key': key,
        Authorization: 'Bearer ' + token,
      },
      body: JSON.stringify({
        bot_id: activeBotId,
        sender_id: String(senderId).slice(0, 64),
        text: scrubbed,
        input_channel: 'livechat',
        metadata: { source: 'CareLoop-VNPT', redacted: true },
      }),
    })
    const bodyText = await response.text()
    const ms = Date.now() - t0
    if (!response.ok) {
      if ([401, 403].includes(response.status))
        throw fault(502, 'VNPT SmartBot từ chối xác thực. Kiểm tra bộ khóa hoặc quyền Bot ID.')
      throw fault(502, `VNPT SmartBot trả lỗi HTTP ${response.status}. Kiểm tra lại Bot ID.`)
    }
    const parsed = parseSmartBotBody(bodyText)
    return {
      ok: true,
      mode: 'vnpt_smartbot_live',
      ms,
      botId: activeBotId,
      redactedText: scrubbed,
      reply: parsed.reply || 'VNPT SmartBot đã tiếp nhận tin nhắn.',
      intent: parsed.intent,
    }
  }

  return {
    configured,
    hasBotId: Boolean(defaultBotId),
    endpoint,
    converse,
  }
}
