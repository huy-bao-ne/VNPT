import { createServer } from 'node:http'
import { randomUUID } from 'node:crypto'
import { faceStorage, saveFaceCredentials, validPair } from '../src/vnpt/vnface-vault.js'

if (process.platform !== 'win32' || faceStorage() !== 'missing')
  throw Error('Cần Windows và kho vnFace trống. Không ghi đè khóa.')
const path = '/setup/' + randomUUID()
let origin,
  used = false
const page = `<!doctype html><html lang="vi"><meta charset="utf-8"><title>CareLoop · Nhập khóa vnFace</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>body{background:#f3f6fc;color:#182747;font:16px/1.5 system-ui;margin:8vh auto;padding:20px;max-width:520px}
main{background:white;padding:32px;border:1px solid #dce5f5;border-radius:18px}b{color:#2652c7}h1{margin:8px 0}p,small{color:#52647f}
input,button{border:1px solid #cdd7ec;border-radius:9px;padding:12px;display:block;width:100%;box-sizing:border-box;margin:6px 0 20px;font:inherit}button{background:#2859e5;color:white;cursor:pointer;font-weight:bold}</style>
<main><b>CareLoop / vnFace</b><h1>Lưu khóa trên máy này</h1>
<p>Chỉ dùng hai giá trị trong mục Thông tin tích hợp. Không nhập mật khẩu đăng nhập.</p>
<form method="post" autocomplete="off"><label>Token-Channel<input type="password" autocomplete="off" name="channel" required minlength="16" maxlength="128"></label>
<label>Access Token<input type="password" autocomplete="off" name="accessToken" required minlength="32" maxlength="12000"></label>
<button type="submit">Mã hóa và lưu trên Windows</button></form><small>Trang dùng một lần, tự đóng kết nối sau 5 phút. Không gọi API VNPT.</small></main></html>`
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
    const pair = {
      channel: form.get('channel')?.trim(),
      accessToken: form.get('accessToken')?.trim(),
    }
    if (!validPair(pair) || form.size !== 2)
      return send(400, 'Định dạng chưa phù hợp. Vui lòng kiểm tra lại hai trường vnFace.')
    if (used) return send(409)
    saveFaceCredentials(pair)
    send(201, 'CareLoop đã lưu cặp khóa vnFace bằng Windows DPAPI. Chưa gọi API.')
    console.log('vnFace · Đã lưu khóa mã hóa.')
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
