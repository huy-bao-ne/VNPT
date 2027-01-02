// Trang Thử nghiệm thực địa: mở phiên cho từng người, ghi ba việc và điểm chấm, rồi tổng hợp báo cáo.
const REGIONS = { north: 'Miền Bắc', central: 'Miền Trung', south: 'Miền Nam' }
export const AGES = {
  '18-59': 'Dưới 60 tuổi',
  '60-69': '60 đến 69 tuổi',
  '70-79': '70 đến 79 tuổi',
  '80+': 'Từ 80 tuổi',
}
export const DEVICES = {
  phone: 'Điện thoại, nghe sát tai',
  speaker: 'Điện thoại bật loa ngoài',
  headset: 'Tai nghe có micro',
  laptop: 'Máy tính xách tay',
  computer: 'Máy tính để bàn, micro rời',
}
// Cách nói cần thu. Máy hay nghe sai khi người già nói nhỏ, nói chậm hoặc ngập ngừng.
export const MANNERS = {
  natural: 'Nói tự nhiên',
  fast: 'Nói nhanh',
  slow: 'Nói chậm',
  pause: 'Nói ngập ngừng, có lúc dừng để nhớ',
  quiet: 'Nói nhỏ',
}
// Mỗi người đọc 10 câu thì mỗi cách nói đúng hai câu. Xoay theo người để câu khẩn có đủ các cách nói.
export function withManners(rows) {
  const keys = Object.keys(MANNERS)
  const seen = new Map()
  return rows.map((r) => {
    const i = seen.get(r.speakerId) ?? Number(r.speakerId.slice(1))
    seen.set(r.speakerId, i + 1)
    return { ...r, manner: keys[i % keys.length] }
  })
}
const NOISES = {
  quiet: 'Phòng yên tĩnh',
  fan: 'Có tiếng quạt',
  tv: 'Có tiếng tivi',
  road: 'Có tiếng xe',
  talker: 'Có người nói xen',
}
const TASKS = {
  auto: [
    'Nhận cuộc gọi hỏi thăm tự động',
    'Bấm Bắt đầu, điện thoại sẽ đổ chuông. Người tham gia nghe máy và trả lời như đang hơi chóng mặt, sáng nay đã uống thuốc.',
  ],
  advice: [
    'Chủ động gọi tư vấn sức khỏe',
    'Trên điện thoại, bấm Hỏi về sức khỏe. Hỏi thử: bị tăng huyết áp thì nên ăn uống thế nào. Hỏi xong thì gác máy.',
  ],
  barge: [
    'Ngắt lời trợ lý giữa cuộc gọi',
    'Gọi thêm một lần. Khi trợ lý đang nói dở, nói chen: khoan, cho tôi hỏi đã. Xong thì gác máy.',
  ],
}
const RESULTS = { self: 'Tự làm được', help: 'Cần trợ giúp', failed: 'Không làm được' }
const RATINGS = {
  hear: ['AI có nghe đúng không?', 'Sai nhiều', 'Rất đúng'],
  fast: ['Phản hồi có nhanh không?', 'Rất chậm', 'Rất nhanh'],
  natural: ['Giọng nói có tự nhiên không?', 'Như máy', 'Rất tự nhiên'],
  echo: ['Có bị vọng tiếng không?', 'Vọng nhiều', 'Không vọng'],
  easy: ['Giao diện có dễ sử dụng không?', 'Rất khó', 'Rất dễ'],
  again: ['Có sẵn sàng sử dụng lại không?', 'Không', 'Rất sẵn sàng'],
}
export const fieldView = { open: '' }

const num = (x, digits = 1) => x.toLocaleString('vi-VN', { maximumFractionDigits: digits })
const percent = (r) => (r?.rate == null ? '—' : num(r.rate * 100) + '%')
const part = (r) => (r?.count ? `<b>${percent(r)}</b> <small>${r.right}/${r.count}</small>` : '—')
const seconds = (ms) => num(ms / 1000, 2) + ' giây'
const options = (list, hint) =>
  `<option value="">${hint}</option>` +
  Object.entries(list)
    .map(([k, name]) => `<option value="${k}">${name}</option>`)
    .join('')

export function renderFieldPage(data, helpers) {
  const open = data.trials.find((t) => t.id === fieldView.open)
  return `<div class="quality-page field-page">
    ${peopleCard(data)}
    ${open ? trialCard(open, helpers) : newCard(data, helpers)}
    ${listCard(data.trials, helpers)}
    ${reportCard(data.report, helpers)}
  </div>`
}

// Mỗi chấm là một mã người tham gia, xếp theo ba miền.
function peopleCard({ codes, trials }) {
  const by = new Map(trials.map((t) => [t.code, t]))
  const dot = (c) => {
    const t = by.get(c)
    return `<i class="${!t ? '' : t.ratings ? 'done' : 'open'}">${c}</i>`
  }
  return `<section class="card box dark people-card"><div class="box-head"><h2>${codes.length} người tham gia</h2>
    <p class="people-key"><span><i></i>Chưa có người</span><span><i class="open"></i>Đang mở phiên</span><span><i class="done"></i>Đã xong</span></p></div>
    ${[
      ['B', 'Miền Bắc'],
      ['T', 'Miền Trung'],
      ['N', 'Miền Nam'],
    ]
      .map(([k, name]) => {
        const list = codes.filter((c) => c[0] === k)
        return `<div class="people-row"><div><b>${name}</b><small>${list.filter((c) => by.has(c)).length} trên ${list.length} người</small></div><div aria-hidden="true">${list.map(dot).join('')}</div></div>`
      })
      .join('')}</section>`
}

function groupRows(title, names, groups) {
  const rows = Object.entries(names).filter(([k]) => groups[k])
  return rows.length
    ? `<tr class="group"><th colspan="4" scope="colgroup">${title}</th></tr>` +
        rows
          .map(([k, name]) => {
            const g = groups[k]
            return `<tr><th scope="row">${name}</th><td data-label="Hiểu đúng">${part(g.all)}</td><td data-label="Sót câu khẩn">${g.urgent ? `${g.missedUrgent}/${g.urgent}` : '—'}</td><td data-label="Báo khẩn nhầm">${g.calm ? `${g.falseUrgent}/${g.calm}` : '—'}</td></tr>`
          })
          .join('')
    : ''
}

function reportCard(r, { icon, btn }) {
  const v = r.voice
  const row = (name, value, note = '') =>
    `<tr><th scope="row">${name}${note ? `<small>${note}</small>` : ''}</th><td>${value}</td></tr>`
  const waiting = '<span class="state idle"><i></i>Chưa có dữ liệu</span>'
  const missed = v && { right: v.missedUrgent, count: v.urgent, rate: v.missedUrgent / v.urgent }
  const wrong = v && { right: v.falseUrgent, count: v.calm, rate: v.falseUrgent / v.calm }
  const regions = (list) =>
    Object.entries(REGIONS)
      .map(([k, name]) => `${name.slice(5)} ${list[k] || 0}/${r.target.perRegion}`)
      .join(', ')
  return `<section class="card box" aria-label="Báo cáo thực nghiệm">
    <div class="box-head"><h2>Báo cáo thực nghiệm</h2>${btn('capture', 'Thu giọng người tham gia', 'Mic', 'btn', 'answers')}</div>
    <div class="detail-body">
      <p class="quality-from">Đã thu giọng <b>${r.readers.count}/${r.target.people} người</b> (${regions(r.readers.region)}). Đã trải nghiệm <b>${r.trials.count}/${r.target.people} người</b> (${regions(r.trials.region)}).</p>
      <div class="quality-split">
        <table class="time-table field-voice"><thead><tr><th>Giọng người thật</th><th>Hiểu đúng</th><th>Sót câu khẩn</th><th>Báo khẩn nhầm</th></tr></thead><tbody>${
          v
            ? `<tr class="sum"><th scope="row">Tất cả ${v.total} câu</th><td data-label="Hiểu đúng">${part(v.all)}</td><td data-label="Sót câu khẩn">${v.urgent ? part(missed) : '—'}</td><td data-label="Báo khẩn nhầm">${v.calm ? part(wrong) : '—'}</td></tr>` +
              groupRows('Theo vùng miền', REGIONS, v.region) +
              groupRows('Theo cách nói', MANNERS, v.manner || {}) +
              groupRows('Theo nhóm tuổi', AGES, v.ageGroup) +
              groupRows('Theo thiết bị', DEVICES, v.device)
            : `<tr><td colspan="4">${waiting}<p class="hint">Thu giọng, chấm bằng lệnh voice:score rồi tải tệp kết quả lên ở Đánh giá chất lượng AI. Giọng máy không được tính vào báo cáo này.</p></td></tr>`
        }</tbody></table>
        <table class="time-table field-trial"><thead><tr><th>Ba việc trải nghiệm</th><th>Kết quả</th></tr></thead><tbody>
          ${row('Cuộc gọi hoàn thành', r.calls.count ? part(r.calls) : waiting, r.unseen ? `${r.unseen} lần không thấy cuộc gọi, không tính` : '')}
          ${row('Phản hồi trung vị', r.latency.count ? `<b>${seconds(r.latency.p50)}</b> <small>${r.latency.count} lượt</small>` : waiting)}
          ${row('Phản hồi P95', r.latency.count ? `<b>${seconds(r.latency.p95)}</b>` : waiting, '95% lượt nhanh hơn mức này')}
          ${row('Ngắt lời được trợ lý', r.barged.count ? part(r.barged) : waiting)}
          ${Object.entries(TASKS)
            .map(([k, [name]]) =>
              row(
                'Tự làm được: ' + name[0].toLowerCase() + name.slice(1),
                r.tasks[k].self.count ? part(r.tasks[k].self) : waiting,
              ),
            )
            .join('')}
        </tbody></table>
      </div>
      <h3>Mức độ hài lòng</h3>
      ${
        r.trials.rated
          ? `<table class="time-table field-marks"><thead><tr><th>Câu hỏi</th><th>Điểm trung bình</th><th>Chấm 4 hoặc 5</th></tr></thead><tbody>${Object.entries(
              RATINGS,
            )
              .map(([k, [name]]) => {
                const m = r.ratings[k]
                return `<tr><th scope="row">${name}</th><td data-label="Điểm trung bình"><span class="mark-bar"><i style="width:${m.mean * 20}%"></i></span><b>${num(m.mean)}</b>/5</td><td data-label="Chấm 4 hoặc 5">${part(m.good)}</td></tr>`
              })
              .join('')}</tbody></table>`
          : waiting
      }
      <p class="hint">${icon('CircleHelp', 15)} Đây là thử nghiệm kỹ thuật và trải nghiệm người dùng, chưa thay thế đánh giá lâm sàng của chuyên gia y tế. Nhóm ít người thì tỷ lệ chỉ để tham khảo.</p>
    </div></section>`
}

function newCard({ codes, trials }, { icon }) {
  const used = new Set(trials.map((t) => t.code))
  const free = codes.filter((c) => !used.has(c))
  const region = { B: 'Bắc', T: 'Trung', N: 'Nam' }
  return `<section class="card box" aria-label="Mở phiên trải nghiệm">
    <div class="box-head"><h2>Mở phiên cho một người</h2></div>
    <div class="detail-body">
      <p class="quality-from">Chỉ dùng tình huống giả định và hồ sơ mẫu. Không ghi tên, số điện thoại hay bệnh thật của người tham gia.</p>
      ${
        free.length
          ? `<form id="field-form" class="person-form">
        <label>Mã người tham gia<select name="code" required><option value="">Chọn mã</option>${free.map((c) => `<option value="${c}">${c}, miền ${region[c[0]]}</option>`).join('')}</select></label>
        <label>Số hồ sơ mẫu đang mở trên điện thoại<input name="person" type="number" min="1" required inputmode="numeric"></label>
        <label>Nhóm tuổi<select name="ageGroup" required>${options(AGES, 'Chọn nhóm tuổi')}</select></label>
        <label>Thiết bị<select name="device" required>${options(DEVICES, 'Chọn thiết bị')}</select></label>
        <label>Môi trường<select name="noise" required>${options(NOISES, 'Chọn môi trường')}</select></label>
        <label>Người tham gia đã đồng ý<select name="consent" required><option value="">Chưa xác nhận</option><option value="signed">Đã có phiếu ký</option><option value="recorded">Đã có bản ghi đồng ý</option></select></label>
        <div class="actions"><button type="submit" class="btn primary">Mở phiên</button></div>
      </form>`
          : `<div class="empty">${icon('CircleCheckBig', 20)} Đã mở phiên cho đủ ${codes.length} người.</div>`
      }
    </div></section>`
}

const seen = (x) =>
  x.call
    ? [
        x.call.completed ? 'Cuộc gọi hoàn thành' : 'Cuộc gọi chưa hoàn thành',
        x.call.totals.length && `${x.call.totals.length} lượt nói đo được`,
        x.call.interrupted && `ngắt lời ${x.call.interrupted} lần`,
      ]
        .filter(Boolean)
        .join(', ')
    : 'Không thấy cuộc gọi nào của hồ sơ này. Kiểm tra số hồ sơ trên điện thoại.'

function trialCard(t, { btn, esc }) {
  const ready = Object.keys(TASKS).every((k) => t.tasks[k]?.result)
  const task = ([key, [name, guide]], i) => {
    const x = t.tasks[key]
    return `<li data-task="${key}"><div><b>${i + 1}. ${name}</b><p>${guide}</p>${x?.result ? `<p class="field-seen"><b>${RESULTS[x.result]}.</b> ${seen(x)}</p>` : ''}</div>
      <div class="field-actions">${
        x && !x.result
          ? Object.entries(RESULTS)
              .map(([k, label]) => btn('field-finish', label, '', 'btn', key + ':' + k))
              .join('')
          : btn(
              'field-start',
              x ? 'Làm lại' : 'Bắt đầu',
              x ? 'RefreshCw' : 'Play',
              x ? 'btn' : 'btn primary',
              key,
            )
      }</div></li>`
  }
  return `<section class="card box" aria-label="Phiên đang mở">
    <div class="box-head"><h2>Phiên ${esc(t.code)}</h2>${btn('field-open', 'Đóng phiên này', 'X', 'btn', '')}</div>
    <div class="detail-body">
      <p class="quality-from">${REGIONS[t.region]}, ${AGES[t.ageGroup].toLowerCase()}, ${DEVICES[t.device].toLowerCase()}, ${NOISES[t.noise].toLowerCase()}. Hồ sơ mẫu số <b>${t.person}</b>.</p>
      <ol class="field-tasks">${Object.entries(TASKS).map(task).join('')}</ol>
      ${
        ready
          ? `<form id="field-rate"><h3>Người tham gia chấm điểm</h3>${Object.entries(RATINGS)
              .map(
                ([k, [name, low, high]]) =>
                  `<fieldset><legend>${name}</legend><div class="marks"><small>${low}</small>${[
                    1, 2, 3, 4, 5,
                  ]
                    .map(
                      (n) =>
                        `<label><input type="radio" name="${k}" value="${n}" required ${t.ratings?.[k] === n ? 'checked' : ''}><span>${n}</span></label>`,
                    )
                    .join('')}<small>${high}</small></div></fieldset>`,
              )
              .join(
                '',
              )}<div class="actions"><button type="submit" class="btn primary">${t.ratings ? 'Lưu lại điểm' : 'Lưu điểm'}</button></div></form>`
          : '<p class="hint">Làm xong ba việc thì phần chấm điểm sẽ hiện ra.</p>'
      }
    </div></section>`
}

function listCard(trials, { btn, when, esc }) {
  if (!trials.length) return ''
  return `<section class="card box" aria-label="Các phiên đã mở">
    <div class="box-head"><h2>Các phiên đã mở</h2><small>${trials.length} người</small></div>
    <div class="detail-body"><table class="time-table"><thead><tr><th>Mã</th><th>Người tham gia</th><th>Tiến độ</th><th></th></tr></thead><tbody>${trials
      .map((t) => {
        const done = Object.keys(TASKS).filter((k) => t.tasks[k]?.result).length
        return `<tr><th scope="row">${esc(t.code)}<small>${when(t.at)}</small></th><td data-label="Người tham gia">${REGIONS[t.region]}, ${AGES[t.ageGroup].toLowerCase()}</td><td data-label="Tiến độ">${done}/3 việc, ${t.ratings ? 'đã chấm điểm' : 'chưa chấm điểm'}</td><td class="field-actions">${btn('field-open', 'Mở', '', 'btn', t.id)}${btn('field-withdraw', 'Rút đồng ý', 'Trash2', 'btn', t.id)}</td></tr>`
      })
      .join('')}</tbody></table></div></section>`
}
