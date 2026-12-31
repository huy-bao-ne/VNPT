import { createServer } from 'node:http'
import { randomUUID } from 'node:crypto'
import { readFileSync, writeFileSync, renameSync, unlinkSync, mkdirSync } from 'node:fs'
import { parseEnv } from 'node:util'
const target = new URL('../.env', import.meta.url)
const isBot = process.argv.includes('--bot-id')
const fields = isBot
  ? ['VNPT_SMARTBOT_BOT_ID']
  : ['VNPT_STT_TOKEN_ID', 'VNPT_STT_TOKEN_KEY', 'VNPT_STT_ACCESS_TOKEN']
function save(values) {
  const prior = readFileSync(target, 'utf8')
  const env = parseEnv(prior)
  if (fields.some((k) => env[k]?.trim())) throw Error('Already configured')
  let next = prior
  for (const [i, key] of fields.entries()) {
    const line = new RegExp('^[ \\t]*' + key + '[ \\t]*=[ \\t]*\\r?$', 'gm')
    const entry = key + '=' + values[i]
    if (Object.hasOwn(env, key)) {
      if (!line.test(next)) throw Error('Non-empty field')
      next = next.replace(line, entry)
    } else next += '\n' + entry + '\n'
  }
  const updated = parseEnv(next)
  if (
    fields.some((k, i) => updated[k] !== values[i]) ||
    Object.keys(env).some((k) => !fields.includes(k) && env[k] !== updated[k])
  )
    throw Error('Cannot preserve existing settings')
  const temp = new URL('../data/import-' + randomUUID() + '.env', import.meta.url)
  mkdirSync(new URL('../data/', import.meta.url), { recursive: true })
  writeFileSync(temp, next, { flag: 'wx', mode: 0o600 })
  try {
    if (readFileSync(target, 'utf8') !== prior) throw Error('Config changed')
    renameSync(temp, target)
  } catch (err) {
    unlinkSync(temp)
    throw err
  }
}
const path = '/setup/' + randomUUID()
let origin,
  used = false
const page = `<!doctype html><html lang="vi"><meta charset="utf-8"><title>CareLoop · Cấu hình VNPT</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>body{background:#f3f6fc;color:#182747;font:16px/1.5 system-ui;margin:8vh auto;padding:20px;max-width:520px}
main{background:white;padding:32px;border:1px solid #dce5f5;border-radius:18px}b{color:#2652c7}h1{margin:8px 0}p,small{color:#52647f}
input,button{border:1px solid #cdd7ec;border-radius:9px;padding:12px;display:block;width:100%;box-sizing:border-box;margin:6px 0 20px;font:inherit}button{background:#2859e5;color:white;cursor:pointer;font-weight:bold}</style>
<main><b>CareLoop / VNPT</b><h1>Lưu khóa trên máy này</h1>
<p>Chỉ bổ sung trường còn trống trong .env của dự án. Không nhập mật khẩu.</p>
<form method="post" autocomplete="off">${fields.map((k) => '<label>' + k + '<input type="password" name="' + k + '" autocomplete="off" required maxlength="6000"></label>').join('')}
<button type="submit">Lưu cấu hình cục bộ</button></form><small>Trang dùng một lần, tự đóng kết nối sau 5 phút. Không gọi API VNPT.</small></main></html>`
function finish() {
  used = true
  server.close()
  clearTimeout(timer)
}
const server = createServer({ requestTimeout: 15000, headersTimeout: 10000 }, async (req, res) => {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Referrer-Policy', 'same-origin')
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'none'; form-action 'self'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'",
  )
  res.setHeader('X-Content-Type-Options', 'nosniff')
  const send = (code, body = '', type = 'text/plain') => {
    res.writeHead(code, { 'Content-Type': type + '; charset=utf-8', Connection: 'close' })
    res.end(body)
  }
  if (used || req.url !== path || 'http://' + req.headers.host !== origin) return send(404)
  if (req.method === 'GET') return send(200, page, 'text/html')
  if (
    req.method !== 'POST' ||
    req.headers.origin !== origin ||
    req.headers['content-type'] !== 'application/x-www-form-urlencoded'
  )
    return send(403, 'Chỉ chấp nhận biểu mẫu từ đúng địa chỉ cục bộ.')
  try {
    let body = ''
    for await (const chunk of req) {
      body += chunk.toString('ascii')
      if (body.length > 40000) return send(413)
    }
    const form = new URLSearchParams(body)
    const values = fields.map((k) =>
      form
        .get(k)
        ?.trim()
        .replace(/^Bearer +/i, ''),
    )
    if (
      form.size !== fields.length ||
      values.some((v) => !v || !/^[a-zA-Z0-9_+./=-]{1,6000}$/.test(v)) ||
      (!isBot && values.some((v) => v.length < 16))
    )
      return send(400, 'Sai định dạng cấu hình.')
    if (used) return send(409)
    save(values)
    send(201, 'Đã lưu ' + fields.length + ' trường trống trong .env. Chưa gọi API.')
    console.log('Đã cập nhật ' + fields.length + ' trường trống.')
    finish()
  } catch {
    send(500, 'Không thể lưu khóa trên máy này. Đã dừng phiên nhập.')
    process.exitCode = 1
    finish()
  }
})
const timer = setTimeout(finish, 300000)
server.listen(0, '127.0.0.1', () => {
  origin = 'http://127.0.0.1:' + server.address().port
  console.log(origin + path)
})
