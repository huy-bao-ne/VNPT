// CareLoop gateway contract only. Never infer a carrier endpoint from a SmartBot token.
export function trialConfig(env) {
  const fields = [
    'CARELOOP_TRIAL_ENDPOINT',
    'CARELOOP_TRIAL_TOKEN',
    'CARELOOP_TRIAL_CALLER',
    'CARELOOP_TRIAL_SCENARIO',
    'CARELOOP_TRIAL_PHONE',
  ]
  const missing = fields.filter((k) => !env[k]?.trim())
  if (missing.length) throw Error('Thiếu ' + missing.join(', '))
  const [endpoint, token, caller, scenario, raw] = fields.map((k) => env[k].trim())
  const url = URL.parse(endpoint)
  if (
    !url ||
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname === '/'
  )
    throw Error('Cần URL HTTPS đầy đủ của cổng gọi thử.')
  const phone = raw.replace(/^0/, '+84')
  if (!/^\+84[35789]\d{8}$/.test(phone)) throw Error('Cần một số di động Việt Nam.')
  if (![caller, scenario].every((s) => /^[a-zA-Z0-9_+.:-]{1,100}$/.test(s)))
    throw Error('Kiểm tra mã kịch bản và định danh gọi ra.')
  return { url, token, caller, scenario, phone }
}
export async function trial(env, confirm, request = fetch) {
  const { url, token, caller, scenario, phone } = trialConfig(env)
  if (!(await confirm({ host: url.host, caller, scenario, masked: '*******' + phone.slice(-3) })))
    return 'Đã hủy, chưa gửi yêu cầu.'
  const id = crypto.randomUUID()
  let response
  try {
    response = await request(url, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
      headers: {
        Authorization: 'Bearer ' + token,
        'Content-Type': 'application/json',
        'Idempotency-Key': id,
      },
      body: JSON.stringify({ requestId: id, to: phone, callerId: caller, scenarioId: scenario }),
    })
    if (response.ok && response.status !== 204) {
      const receipt = await response.json()
      if (receipt.accepted === true && typeof receipt.callId === 'string' && receipt.callId.trim())
        return 'Cổng đã nhận yêu cầu ' + id + '. Chưa xác nhận đổ chuông hoặc bắt máy.'
    }
  } catch {}
  throw Error(
    'Chưa xác nhận được yêu cầu ' +
      id +
      (response ? ' (HTTP ' + response.status + ')' : '') +
      '. Tra cứu tại tổng đài trước khi gọi lại.',
  )
}
