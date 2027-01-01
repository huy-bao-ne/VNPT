// Tab So sánh mô hình: bộ luật đang dùng trong cuộc gọi, PhoBERT và XLM-R trên cùng một lời đáp.
// Quản trị viên chỉ thấy số tổng hợp. Bác sĩ thấy thêm từng câu để xác nhận nhãn đúng.
import { INTENTS } from './quality.js'

const MODELS = { phobert: 'PhoBERT', xlmr: 'XLM-R' }
const STATUS = {
  agree: ['good', 'Đồng thuận'],
  review: ['warn', 'Cần xem lại'],
  urgent: ['bad', 'Ưu tiên xem xét'],
  partial: ['idle', 'Thiếu một mô hình'],
}
const SHOW = {
  open: 'Lệch và chưa xác nhận',
  urgent: 'Liên quan nguy cơ khẩn',
  agree: 'Đồng thuận',
  done: 'Đã xác nhận',
  all: 'Tất cả câu',
}
const SERVICE = {
  ok: ['good', 'Đang hoạt động'],
  partial: ['warn', 'Thiếu một mô hình'],
  offline: ['bad', 'Mất kết nối'],
  off: ['idle', 'Đang tắt'],
  shadow_off: ['idle', 'Đang tắt'],
  config: ['bad', 'Cấu hình sai'],
}
const WHY = {
  off: 'Đặt AI_INFERENCE_ENABLED=true trong tệp .env rồi chạy lại máy chủ để bật.',
  shadow_off:
    'Bản này chỉ hỗ trợ chạy đối chiếu. Đặt AI_SHADOW_MODE=true trong tệp .env để bật lại.',
  config: 'Kiểm tra AI_SERVICE_URL và AI_TIMEOUT_MS trong tệp .env.',
  offline: 'Cuộc gọi vẫn chạy bình thường bằng bộ luật. Chạy lại AI Service để tiếp tục đối chiếu.',
}
const PAGE = 25
// draft giữ nhãn đang chọn dở, vì trang tự vẽ lại khi có dữ liệu mới.
export const modelsView = { show: 'open', limit: PAGE, draft: {} }

const number = (x, digits = 1) => x.toLocaleString('vi-VN', { maximumFractionDigits: digits })
const percent = (x) => (x == null ? '—' : number(x * 100) + '%')
const part = (r) => `${percent(r.rate)} <small>${r.count}/${r.of}</small>`
const ms = (x) => number(x, 0) + ' ms'
const state = ([tone, label]) => `<span class="state ${tone}"><i></i>${label}</span>`

export const pickChecks = (rows, show) =>
  rows.filter(
    (r) =>
      show === 'all' ||
      (show === 'done' && r.label) ||
      (show === 'urgent' && r.status === 'urgent') ||
      (show === 'agree' && r.status === 'agree') ||
      (show === 'open' && !r.label && r.status !== 'agree'),
  )

export function renderModelsPage(data, helpers) {
  const { summary, rows } = data
  const empty = `<section class="card"><div class="empty">${helpers.icon('ScanSearch', 20)} Chưa có lượt nào để so sánh. Số liệu xuất hiện sau khi người bệnh trả lời trong cuộc gọi.</div></section>`
  return `<div class="quality-page models-page">
    ${serviceCard(data, helpers)}
    ${summary.count ? summaryCard(data) + (rows ? checksCard(rows, summary, helpers) : '') : empty}
  </div>`
}

function serviceCard({ service, stats, target, summary }, { esc, icon }) {
  const lost = stats.timeout + stats.offline + stats.bad + stats.busy
  const speed = (name, t, note = '') =>
    `<tr><th scope="row">${name}${note ? `<small>${note}</small>` : ''}</th><td data-label="P50">${t.count ? ms(t.p50) : '—'}</td><td data-label="P95"><b>${t.count ? ms(t.p95) : '—'}</b></td><td data-label="Mục tiêu P95">${state(t.ok == null ? ['idle', 'Chưa đo'] : t.ok ? ['good', 'Đạt'] : ['bad', 'Chưa đạt'])}</td></tr>`
  return `<section class="card" aria-label="Dịch vụ mô hình">
    <div class="panel-title"><h2>Mô hình chạy đối chiếu</h2>${state(SERVICE[service.state])}</div>
    <div class="detail-body">
      <p class="quality-from">Người bệnh luôn nhận câu trả lời từ hệ thống hiện tại. Hai mô hình chạy sau đó để so sánh, <b>không đổi câu trả lời và không hạ cảnh báo khẩn</b>.${WHY[service.state] ? ' ' + WHY[service.state] : ''}</p>
      <table class="time-table"><thead><tr><th>Thời gian suy luận trên CPU</th><th>P50</th><th>P95</th><th>Mục tiêu P95 ≤ ${target} ms</th></tr></thead><tbody>
        ${Object.entries(MODELS)
          .map(([k, name]) => {
            const m = summary.models[k]
            return speed(name, m, m.versions.map(esc).join(', '))
          })
          .join('')}
        ${speed('Cả lượt so sánh', summary.total, 'Hai mô hình chạy lần lượt, tính cả đường truyền')}
      </tbody></table>
      <p class="hint">${icon('CircleHelp', 15)} Từ lúc máy chủ chạy: gửi ${stats.sent} lượt, lưu ${stats.saved}${
        lost
          ? `, bỏ ${lost} (quá thời gian ${stats.timeout}, mất kết nối ${stats.offline}, kết quả hỏng ${stats.bad}, dịch vụ bận ${stats.busy})`
          : ''
      }. Lượt bị bỏ không ảnh hưởng cuộc gọi.</p>
    </div></section>`
}

function summaryCard({ summary: s }) {
  const row = (name, value) => `<tr><th scope="row">${name}</th><td>${value}</td></tr>`
  return `<section class="card" aria-label="Kết quả so sánh">
    <div class="panel-title"><h2>Kết quả so sánh</h2><small>${s.count} câu</small></div>
    <div class="detail-body">
      <dl class="model-facts">
        <div><dt>Cả ba cùng nhãn</dt><dd>${percent(s.agree.rate)}<small>${s.agree.count}/${s.agree.of} câu</small></dd></div>
        <div><dt>Ưu tiên xem xét</dt><dd>${s.urgentOpen}<small>câu liên quan nguy cơ khẩn, chưa xác nhận</small></dd></div>
        <div><dt>Bác sĩ đã xác nhận</dt><dd>${s.judged}<small>câu có nhãn đúng</small></dd></div>
      </dl>
      <div class="quality-split">
        <table class="time-table model-pairs"><thead><tr><th>Chỉ số</th><th>Kết quả</th></tr></thead><tbody>
          ${row('Bộ luật và PhoBERT cùng nhãn', part(s.pairs.rule_phobert))}
          ${row('Bộ luật và XLM-R cùng nhãn', part(s.pairs.rule_xlmr))}
          ${row('PhoBERT và XLM-R cùng nhãn', part(s.pairs.phobert_xlmr))}
          ${row('Độ tự tin trung bình của PhoBERT', percent(s.models.phobert.confidence))}
          ${row('Độ tự tin trung bình của XLM-R', percent(s.models.xlmr.confidence))}
          ${row('Bộ luật báo khẩn nhưng PhoBERT không thấy', s.missed.phobert + ' câu')}
          ${row('Bộ luật báo khẩn nhưng XLM-R không thấy', s.missed.xlmr + ' câu')}
          ${
            s.judged
              ? row('Bộ luật đúng với nhãn bác sĩ', part(s.right.rule)) +
                row('PhoBERT đúng với nhãn bác sĩ', part(s.right.phobert)) +
                row('XLM-R đúng với nhãn bác sĩ', part(s.right.xlmr))
              : ''
          }
        </tbody></table>
        <table class="time-table model-pairs"><thead><tr><th>Nhãn của bộ luật</th><th>Số câu</th><th>Có mô hình lệch</th></tr></thead><tbody>${s.labels
          .map(
            (l) =>
              `<tr><th scope="row">${INTENTS[l.label]}</th><td data-label="Số câu">${l.of}</td><td data-label="Có mô hình lệch">${part(l)}</td></tr>`,
          )
          .join('')}</tbody></table>
      </div>
      ${s.judged ? '<p class="quality-from">Bác sĩ thường xác nhận các câu bị lệch trước, nên tỷ lệ đúng ở đây thấp hơn thực tế.</p>' : ''}
    </div></section>`
}

function checksCard(all, summary, { esc, icon, btn }) {
  const list = pickChecks(all, modelsView.show)
  const labels = Object.entries(INTENTS).filter(([k]) => !['unclear', 'silent'].includes(k))
  const guess = (r, k) => {
    const m = r.models[k]
    if (!m) return '<small>Không có kết quả</small>'
    const near = m.intent !== 'urgent' && m.urgent >= 0.2
    return `<b>${INTENTS[m.intent]}</b><small>${percent(m.confidence)}${near ? `, nghi khẩn ${percent(m.urgent)}` : ''}</small>`
  }
  const item = (r) => `<tr data-check="${r.id}" data-status="${r.status}">
    <th scope="row">“${esc(r.answer)}”${r.question ? `<small>Sau câu hỏi: ${esc(r.question)}</small>` : ''}</th>
    <td data-label="Bộ luật"><b>${INTENTS[r.rule.intent]}</b>${r.alarm ? '<small>Đã báo khẩn</small>' : ''}</td>
    <td data-label="PhoBERT">${guess(r, 'phobert')}</td>
    <td data-label="XLM-R">${guess(r, 'xlmr')}</td>
    <td data-label="Đánh giá">${state(STATUS[r.status])}</td>
    <td class="model-label"><select aria-label="Nhãn đúng của câu ${esc(r.answer)}"><option value="">Chọn nhãn đúng</option>${labels
      .map(
        ([k, name]) =>
          `<option value="${k}" ${(modelsView.draft[r.id] ?? r.label) === k ? 'selected' : ''}>${name}</option>`,
      )
      .join('')}</select>
      <div>${btn('model-label', r.label ? 'Sửa nhãn' : 'Xác nhận', 'Check', 'btn', r.id)}${btn('model-remove', 'Xóa', '', 'btn', r.id)}</div></td></tr>`
  return `<section class="card" aria-label="Từng câu so sánh">
    <div class="panel-title"><h2>Từng câu so sánh</h2>${
      summary.judged
        ? btn('model-export', `Xuất ${summary.judged} câu đã xác nhận`, 'FileText')
        : ''
    }</div>
    <div class="detail-body">
      <p class="quality-from">Tên, số điện thoại và địa chỉ đã được che trước khi gửi và lưu. Nếu một câu vẫn lộ thông tin riêng, hãy xóa câu đó.</p>
      <div class="quality-filters"><label><span>Hiện</span><select id="model-show">${Object.entries(
        SHOW,
      )
        .map(
          ([k, name]) =>
            `<option value="${k}" ${modelsView.show === k ? 'selected' : ''}>${name}</option>`,
        )
        .join('')}</select></label></div>
      ${
        list.length
          ? `<table class="time-table model-table"><thead><tr><th>Câu nói</th><th>Bộ luật</th><th>PhoBERT</th><th>XLM-R</th><th>Đánh giá</th><th>Nhãn đúng</th></tr></thead><tbody>${list
              .slice(0, modelsView.limit)
              .map(item)
              .join('')}</tbody></table>${
              list.length > modelsView.limit
                ? btn(
                    'model-more',
                    `Xem thêm, còn ${list.length - modelsView.limit} câu`,
                    '',
                    'btn wide',
                  )
                : ''
            }`
          : `<div class="empty">${icon('CircleCheckBig', 20)} Không có câu nào theo bộ lọc này.</div>`
      }
    </div></section>`
}
