// Nhật ký máy chủ không được chứa lời người bệnh, số điện thoại hay khóa truy cập. Thông báo lỗi
// của thư viện có thể chép lại dữ liệu vào, ví dụ lỗi đọc JSON trích nguyên đoạn văn bản.
const SECRET =
  /\beyJ[\w-]+(?:\.[\w-]+)*|\b(?=[\w-]*\d)(?=[\w-]*[A-Za-z])[\w-]{32,}\b|(?<=(?:bearer|token|password|secret|api[_-]?key)["']?\s*[:=]?\s*)[^\s"',;]{6,}/gi
const PHONE = /(?<!\d)(?:\+?84|0)(?:[ .-]?\d){8,10}(?!\d)/g
const ID = /(?<!\d)\d{9,12}(?!\d)/g
// Chuỗi trong ngoặc có khoảng trắng là văn bản, tên bảng hay tên trường thì không có khoảng trắng.
const QUOTED = /"[^"\n]*\s[^"\n]*"|“[^”\n]*”|'[^'\n]*\s[^'\n]*'/g

export function scrub(value) {
  const text = value instanceof Error ? value.message : String(value)
  return text
    .replace(SECRET, '[khóa]')
    .replace(PHONE, '[SDT]')
    .replace(ID, '[số]')
    .replace(QUOTED, '"…"')
    .slice(0, 400)
}

// Lọc ở một chỗ để dòng nhật ký nào thêm sau này cũng được che.
export function guardConsole(target = console) {
  for (const level of ['log', 'info', 'warn', 'error', 'debug']) {
    const write = target[level].bind(target)
    target[level] = (...args) =>
      write(...args.map((x) => (['number', 'boolean'].includes(typeof x) ? x : scrub(x))))
  }
}
