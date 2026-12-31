import test from 'node:test'
import assert from 'node:assert/strict'
import { trial } from '../src/vnpt/phone-trial.js'
const env = {
  CARELOOP_TRIAL_ENDPOINT: 'https://example.invalid/trial',
  CARELOOP_TRIAL_TOKEN: 'mock',
  CARELOOP_TRIAL_CALLER: 'demo',
  CARELOOP_TRIAL_SCENARIO: 'hello',
  CARELOOP_TRIAL_PHONE: '0900000000',
}
test('Không gọi khi thiếu quyền, số không hợp lệ hoặc chưa xác nhận', async () => {
  let calls = 0
  const send = () => {
    calls++
  }
  for (const bad of [
    {},
    { ...env, CARELOOP_TRIAL_PHONE: '115' },
    { ...env, CARELOOP_TRIAL_ENDPOINT: 'http://example.invalid/trial' },
  ])
    await assert.rejects(trial(bad, () => true, send))
  await trial(env, () => false, send)
  assert.equal(calls, 0)
})
test('Chỉ một số, không gửi hồ sơ, không tự gọi lại', async () => {
  let sent = 0
  const send = async (url, opt) => {
    sent++
    const body = JSON.parse(opt.body)
    assert.deepEqual(Object.keys(body).sort(), ['callerId', 'requestId', 'scenarioId', 'to'])
    assert.equal(body.to, '+84900000000')
    assert.equal(body.requestId, opt.headers['Idempotency-Key'])
    return Response.json({ accepted: true, callId: 'demo' })
  }
  assert.match(await trial(env, () => true, send), /Chưa xác nhận/)
  assert.equal(sent, 1)
  await assert.rejects(
    trial(
      env,
      () => true,
      () => {
        sent++
        throw Error('timeout')
      },
    ),
    /Tra cứu/,
  )
  assert.equal(sent, 2)
})
