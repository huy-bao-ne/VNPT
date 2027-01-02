import { tabBar, tabPane } from './frame.js'
const day = 86400000
const vn = (t) => new Date(t + 25200000).toISOString().slice(0, 10)
let start = vn(Date.now() - 29 * day),
  end = vn(Date.now()),
  groups = [],
  ticket = 0
const ai = [
  'Benchmark SmartBot · 300 câu STT tổng hợp',
  [
    ['Phiên bản', 'Accuracy', 'Macro F1', 'Recall khẩn', 'Báo nhầm', 'P50 ms', 'P95 ms'],
    ['Trước 16.2', '22,0%', '16,2%', '42/60', '12/240', '—', '294'],
    ['16.3', '61,7%', '73,7%', '38/60', '8/240', '—', '263'],
    ['16.4', '72,0%', '78,8%', '55/60', '14/240', '278,13', '331,25'],
  ],
]
function csv(rows) {
  const text = rows
    .map((r) =>
      r
        .map((v) => {
          let s = String(v)
          if (/^\s*[=+@-]/.test(s)) s = "'" + s
          return '"' + s.replaceAll('"', '""') + '"'
        })
        .join(','),
    )
    .join('\r\n')
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob(['\ufeff' + text], { type: 'text/csv;charset=utf-8' }))
  a.download = 'CareLoop-' + start + '-' + end + '.csv'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
export function analyticsPage(api, esc) {
  const block = ([name, rows], i) => {
    const bars = [1, 2, 4, 5].includes(i),
      max = bars ? Math.max(1, ...rows.map((r) => r[1])) : 1
    return `<article class="card box"><h2>${esc(name)}</h2>${i === 7 ? '<p>Nguồn benchmark/REPORT.md và comparison.csv · 01/01/2027. Số đo ngoại tuyến cố định, không áp dụng bộ lọc ngày. — là chưa có số đo.</p>' : ''}${!rows.length ? 'Chưa có dữ liệu' : '<div class="suite-scroll"><table>' + rows.map((row) => '<tr>' + row.map((v, j) => '<td>' + esc(v) + (bars && j === 0 ? '<meter min="0" max="' + max + '" value="' + row[1] + '"></meter>' : '') + '</td>').join('') + '</tr>').join('') + '</table></div>'}</article>`
  }
  document.querySelector('#head').innerHTML =
    '<div class="heading"><div><h1>Phân tích CareLoop</h1></div></div>'
  const root = document.querySelector('#content')
  root.innerHTML = `<section class="suite" id="analysis"><div class="card box suite-tools"><label>Từ ngày<input type="date" value="${start}"></label><label>Đến ngày<input type="date" value="${end}"></label><button id="apply-range" class="btn primary">Phân tích</button><button id="csv" class="btn">Xuất CSV</button><button id="pdf" class="btn">In / PDF</button></div><div id="summary"></div></section>`
  const host = root.querySelector('#summary'),
    save = root.querySelector('#csv'),
    pdf = root.querySelector('#pdf')
  async function load() {
    const id = ++ticket
    const [a, b] = [...root.querySelectorAll('#analysis input')].map((x) => x.value)
    const from = Date.parse(a + 'T00:00:00+07:00'),
      until = Date.parse(b + 'T00:00:00+07:00') + day
    save.disabled = pdf.disabled = true
    if (!(until > from && until - from <= 366 * day)) {
      host.textContent = 'Chọn khoảng hợp lệ, tối đa 366 ngày.'
      return
    }
    host.innerHTML = '<p role="status">Đang tổng hợp…</p>'
    try {
      const data = await api('state?page=analytics&from=' + from + '&until=' + until)
      if (id !== ticket || !host.isConnected) return
      start = a
      end = b
      groups = [...data.groups, ai]
      host.innerHTML =
        '<p><b>' +
        a +
        ' — ' +
        b +
        '</b> · Dữ liệu vận hành của hệ thống. Ca nhận tính cho người tiếp nhận, tồn và đóng tính theo người phụ trách cuối. Thời lượng giám sát chỉ là ước tính.</p>' +
        tabBar(
          'analysis',
          [
            ['Người bệnh và liên lạc', 'Nhóm, bệnh nền, nguy cơ, cuộc gọi'],
            ['Theo thời gian', 'Giờ bắt đầu và từng ngày'],
            ['Nhân viên và mô hình', 'Ca mở trong kỳ, benchmark SmartBot'],
          ],
          'Các phần của Phân tích',
        ) +
        [[0, 1, 2, 3], [4, 5], groups.map((_, i) => i).slice(6)]
          .map((part, k) =>
            tabPane(
              'analysis',
              k,
              '<div class="suite-grid">' + part.map((i) => block(groups[i], i)).join('') + '</div>',
            ),
          )
          .join('')
      save.disabled = pdf.disabled = false
    } catch {
      host.innerHTML = '<p role="alert">Không thể tải. Bấm Phân tích để thử lại.</p>'
    }
  }
  root.querySelector('#apply-range').onclick = load
  save.onclick = () => csv([[start, end], ...groups.flatMap(([k, r]) => [[k], ...r])])
  pdf.onclick = () => window.print()
  load()
}
