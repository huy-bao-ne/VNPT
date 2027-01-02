// Trang Trạng thái dịch vụ của quản trị viên: tám dịch vụ và thời gian từng công đoạn cuộc gọi.
import { tabBar, tabPane } from './frame.js'
const TONE = { ok: 'good', configured: 'idle', fallback: 'warn', missing: 'idle' }
const toneOf = (state) => TONE[state] || 'bad'
export const formatMs = (ms) =>
  ms == null
    ? '—'
    : ms < 10
      ? ms.toLocaleString('vi-VN', { maximumFractionDigits: 1 }) + ' ms'
      : Math.round(ms).toLocaleString('vi-VN') + ' ms'

export function renderServicesPage({ services, timing }, helpers) {
  const count = (tone) => services.filter((s) => toneOf(s.state) === tone).length
  const { icon, btn } = helpers
  const { total } = timing
  return `<div class="service-page">
    ${tabBar(
      'services',
      [
        ['Dịch vụ đang dùng', `${count('good')} hoạt động, ${count('warn')} dùng dự phòng`],
        [
          'Tốc độ trả lời',
          total.count ? `Trung vị ${formatMs(total.p50)} một lượt` : 'Chưa có lượt nói',
        ],
      ],
      'Các phần của Trạng thái dịch vụ',
    )}
    ${tabPane(
      'services',
      0,
      `<section class="card box">
      <div class="box-head"><h2>Dịch vụ cuộc gọi đang dùng</h2>
        ${btn('service-test', 'Kiểm tra tất cả', 'RefreshCw', 'btn primary', 'all')}</div>
      <div class="detail-body">
        <p class="service-summary" role="status">
          <span class="state good"><i></i>${count('good')} hoạt động</span>
          <span class="state bad"><i></i>${count('bad')} gặp lỗi</span>
          <span class="state warn"><i></i>${count('warn')} dùng dự phòng</span>
          <span class="state idle"><i></i>${count('idle')} chưa kiểm tra</span>
        </p>
        <div class="service-list">
          <div class="service-head" aria-hidden="true"><span>Dịch vụ</span><span>Trạng thái</span><span>Độ trễ</span><span>Kiểm tra</span></div>
          ${services.map((s) => serviceRow(s, helpers)).join('')}
        </div>
        <p class="hint">${icon('CircleHelp', 15)} Mỗi lần kiểm tra gửi một câu mẫu hoặc ảnh đơn giả lập tới VNPT và có thể tính vào hạn mức. Trạng thái cũng tự cập nhật theo cuộc gọi thật. Khởi động lại máy chủ thì các dịch vụ trở về chưa kiểm tra.</p>
      </div>
    </section>`,
    )}
    ${tabPane('services', 1, timingCard(timing, helpers))}
  </div>`
}

function serviceRow(s, { esc, btn, when }) {
  const slow = s.state === 'ok' && s.target && s.ms >= s.target
  return `<article class="service-row" data-service="${s.key}" data-state="${s.state}">
    <div><b>${esc(s.name)}</b><small>${esc(s.use)}</small></div>
    <div><span class="state ${toneOf(s.state)}"><i></i>${esc(s.label)}</span>
      ${s.detail ? `<small>${esc(s.detail)}</small>` : ''}
      ${s.fallback ? `<small><b>Đang thay bằng:</b> ${esc(s.fallback)}</small>` : ''}
      ${
        s.guard && s.guard.state !== 'closed'
          ? `<small class="late"><b>${s.guard.state === 'open' ? `Tạm ngừng gọi, thử lại sau ${s.guard.retryInSec} giây` : 'Sẽ thử lại ở lượt kế tiếp'}.</b> Cảnh báo khẩn vẫn chạy vì dùng bộ luật trên máy chủ.</small>`
          : ''
      }
      ${s.guard?.retried ? `<small>Đã tự thử lại ${s.guard.retried} lần</small>` : ''}
      ${s.days != null ? `<small>Khóa còn ${s.days} ngày</small>` : ''}</div>
    <div class="service-ms"><b>${formatMs(s.ms)}</b>
      ${slow ? `<small class="late">Chậm hơn mục tiêu ${formatMs(s.target)}</small>` : ''}
      ${s.at ? `<small>${s.source === 'test' ? 'Kiểm tra' : 'Cuộc gọi'} ${when(s.at)}</small>` : ''}</div>
    ${btn('service-test', 'Kiểm tra', '', 'btn', s.key)}
  </article>`
}

function timingCard({ stages, total, cut, late, slowest }, { esc }) {
  const rows = [...stages, total, cut]
  // Một thang đo chung cho mọi hàng để so được công đoạn nào chiếm nhiều thời gian nhất.
  const scale = Math.max(3000, ...rows.map((r) => r.p95)) * 1.05
  const at = (ms) => Math.min(100, (ms / scale) * 100).toFixed(1) + '%'
  const row = (r) => `<tr class="${r.key === 'total' ? 'sum' : ''}" data-stage="${r.key}">
    <th scope="row">${esc(r.name)}</th>
    <td data-label="Mục tiêu">${r.target ? '≤ ' + formatMs(r.target) : 'Không đặt'}${r.median ? `<br><small>trung vị ≤ ${formatMs(r.median)}</small>` : ''}</td>
    <td data-label="Trung vị">${r.count ? formatMs(r.p50) : '—'}</td>
    <td data-label="P95">${r.count ? formatMs(r.p95) : '—'}</td>
    <td data-label="So mục tiêu">${r.ok == null ? '—' : `<span class="state ${r.ok ? 'good' : 'bad'}"><i></i>${r.ok ? 'Đạt' : r.p95 <= r.target ? 'Trung vị chậm' : r.p50 < r.target ? 'P95 chậm' : 'Chậm'}</span>`}</td>
    <td data-label="Số lượt">${r.count}</td>
    <td class="bar-cell" aria-hidden="true">${
      r.count
        ? `<div class="time-bar" title="Trung vị ${formatMs(r.p50)}, P95 ${formatMs(r.p95)}"><i style="width:${at(r.p95)}"></i><b style="width:${at(r.p50)}"></b>${r.target ? `<u style="left:${at(r.target)}"></u>` : ''}</div>`
        : ''
    }</td></tr>`
  return `<section class="card box" aria-label="Thời gian mỗi lượt nói">
    <div class="box-head"><h2>Mỗi lượt nói mất bao lâu</h2><small>7 ngày gần nhất</small></div>
    <div class="detail-body">
      ${
        rows.some((r) => r.count)
          ? `<table class="time-table"><thead><tr><th>Công đoạn</th><th>Mục tiêu</th><th>Trung vị</th><th>P95</th><th>So mục tiêu</th><th>Số lượt</th>
            <th><span class="time-key"><b></b>Trung vị <i></i>P95 <u></u>Mục tiêu</span></th></tr></thead>
            <tbody>${rows.map(row).join('')}</tbody></table>
          <p class="hint">P95 nghĩa là 95% số lượt nhanh hơn mức này. Mục tiêu tính theo P95, riêng tổng thời gian có thêm mức trung vị. Nhận diện chạy ngay trong lúc chờ nên các công đoạn có thể trùng thời gian. Tổng thời gian chỉ đo khi người bệnh nói rảnh tay trên trang điện thoại. Giọng đọc lấy từ bản đã lưu nên có lượt gần 0 ms.</p>`
          : '<div class="empty">Chưa có lượt nói nào. Gọi thử một người bệnh để bắt đầu đo.</div>'
      }
      ${
        late.count
          ? `<p class="late-note"><b>${late.count}/${late.of} lượt chờ từ 3 giây trở lên.</b> Công đoạn lâu nhất trong các lượt này: ${late.causes.map((c) => `${esc(c.name.toLowerCase())} (${c.count} lượt)`).join(', ')}.</p>`
          : ''
      }
      ${
        slowest.length
          ? `<details class="slow-turns"><summary>Các lượt chậm nhất</summary>
            <table class="time-table"><thead><tr><th>Cuộc gọi</th><th>Tổng</th><th>Chờ nói xong</th><th>Nhận diện</th><th>AI</th><th>RAG</th><th>Lưu</th><th>Giọng đọc</th><th>Phát</th><th>Lâu nhất</th></tr></thead>
            <tbody>${slowest
              .map(
                (t) =>
                  `<tr><th scope="row">#${t.callId}, lượt ${Math.floor(t.turn / 2)}</th>${[
                    ['Tổng', 'total'],
                    ['Chờ nói xong', 'pause'],
                    ['Nhận diện', 'stt'],
                    ['AI', 'ai'],
                    ['RAG', 'rag'],
                    ['Lưu', 'db'],
                    ['Giọng đọc', 'tts'],
                    ['Phát', 'play'],
                  ]
                    .map(
                      ([label, k]) =>
                        `<td data-label="${label}">${t.slowest === k ? `<b>${formatMs(t[k])}</b>` : formatMs(t[k])}</td>`,
                    )
                    .join('')}<td data-label="Lâu nhất">${esc(t.slowestName)}</td></tr>`,
              )
              .join('')}</tbody></table></details>`
          : ''
      }
    </div>
  </section>`
}
