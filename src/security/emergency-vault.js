import { randomBytes } from 'node:crypto'

// S4 RAM Vault: Giữ tạm số điện thoại và địa chỉ người bệnh trong RAM theo từng cuộc gọi.
// Dập máy thường xóa ngay; ca khẩn giữ tối đa 30 phút hoặc xóa ngay khi người trực tiếp nhận.

const URGENT_HOLD_MS = 30 * 60 * 1000
const CALL_HOLD_MS = 15 * 60 * 1000

export function createEmergencyVault(clock = Date.now) {
  const byToken = new Map()
  const callToToken = new Map()
  const caseToToken = new Map()
  let staged = 0,
    erasedOnHangup = 0,
    urgentEscalated = 0,
    releasedOnTake = 0

  function sweep() {
    const now = clock()
    for (const [tok, entry] of byToken) {
      if (entry.expiresAt <= now) {
        byToken.delete(tok)
        callToToken.delete(entry.callId)
        if (entry.caseId) caseToToken.delete(entry.caseId)
      }
    }
  }

  function stage(callId, contact) {
    sweep()
    const token = ' s4_' + randomBytes(12).toString('hex')
    const cleanToken = token.trim()
    const now = clock()
    byToken.set(cleanToken, {
      token: cleanToken,
      callId,
      caseId: null,
      urgent: false,
      pseudoId: contact.pseudoId,
      phone: contact.phone,
      address: contact.address,
      relativeName: contact.relative ? contact.relativeName : '',
      relativePhone: contact.relative ? contact.relPhone : '',
      expiresAt: now + CALL_HOLD_MS,
    })
    callToToken.set(callId, cleanToken)
    staged++
    return cleanToken
  }

  function promoteUrgent(callId, caseId) {
    sweep()
    const tok = callToToken.get(callId)
    const entry = tok ? byToken.get(tok) : null
    if (!entry) return null
    entry.urgent = true
    entry.caseId = caseId
    entry.expiresAt = clock() + URGENT_HOLD_MS
    caseToToken.set(caseId, tok)
    urgentEscalated++
    return {
      token: tok,
      pseudoId: entry.pseudoId,
      hasAddressInRam: Boolean(entry.address),
      hasRelativeInRam: Boolean(entry.relativePhone),
      expiresAt: entry.expiresAt,
    }
  }

  function releaseCall(callId) {
    sweep()
    const tok = callToToken.get(callId)
    if (!tok) return false
    const entry = byToken.get(tok)
    if (entry && !entry.urgent) {
      byToken.delete(tok)
      callToToken.delete(callId)
      erasedOnHangup++
      return true
    }
    return false
  }

  function acknowledgeCase(caseId) {
    sweep()
    const tok = caseToToken.get(caseId)
    if (!tok) return false
    const entry = byToken.get(tok)
    caseToToken.delete(caseId)
    if (entry) {
      callToToken.delete(entry.callId)
      byToken.delete(tok)
      releasedOnTake++
      return true
    }
    return false
  }

  function readByToken(token) {
    sweep()
    return byToken.get(token) || null
  }

  function stats() {
    sweep()
    let urgentHeld = 0
    for (const entry of byToken.values()) if (entry.urgent) urgentHeld++
    return {
      activeInRam: byToken.size,
      urgentHeldInRam: urgentHeld,
      stagedTotal: staged,
      erasedOnHangup,
      urgentEscalated,
      releasedOnTake,
    }
  }

  return { stage, promoteUrgent, releaseCall, acknowledgeCase, readByToken, stats }
}
