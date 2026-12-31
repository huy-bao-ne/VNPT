// Metadata hints for the portal only. They never authorize a request.
export function tokenDays(raw) {
  const parts = raw
    ?.trim()
    .replace(/^Bearer(?:\s+|$)/i, '')
    .split('.')
  if (parts?.length !== 3) return null
  try {
    const claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'))
    if (Number.isFinite(claims.exp)) {
      return Math.max(0, Math.ceil((claims.exp * 1000 - Date.now()) / 86400000))
    }
    if (Number.isFinite(claims.iat) && Number.isFinite(claims.remaining_days)) {
      return Math.max(
        0,
        Math.ceil(claims.remaining_days - (Date.now() / 1000 - claims.iat) / 86400),
      )
    }
  } catch {}
  // A fixed remaining_days field without a reference date is not a countdown.
  return null
}
