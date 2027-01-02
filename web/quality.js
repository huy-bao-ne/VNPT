// Trang Đánh giá chất lượng AI của quản trị viên: điểm so với mục tiêu, từng lần chấm, từng câu sai.
import { tabBar, tabPane } from './frame.js'
export const INTENTS = {
  confirm: 'Xác nhận',
  not_done: 'Chưa thực hiện',
  deny: 'Phủ định',
  better: 'Có cải thiện',
  same: 'Chưa cải thiện',
  worse: 'Nặng hơn',
  unsure: 'Không chắc chắn',
  pause: 'Xin chờ',
  repeat: 'Xin nhắc lại',
  urgent: 'Dấu hiệu khẩn',
  other: 'Câu kể khác',
  unclear: 'Chưa rõ, hỏi lại',
  silent: 'Không nghe ra chữ',
}
const CAUSES = {
  audio: 'Âm thanh',
  stt: 'Speech to Text',
  intent: 'Hiểu ý định',
  risk: 'Phân loại nguy cơ',
  dialogue: 'Xử lý hội thoại',
}
const CAUSE_HINTS = {
  audio: 'Mất gần hết chữ hoặc không nghe ra gì',
  stt: 'Câu gốc hiểu đúng nhưng chữ nghe được bị sai',
  intent: 'Chữ đúng nhưng hiểu sang ý khác hoặc chưa hiểu',
  risk: 'Sót dấu hiệu khẩn hoặc báo khẩn nhầm',
  dialogue: 'Hiểu đúng ý nhưng trợ lý đáp chưa đúng',
}
const RISKS = { urgent: 'Khẩn cấp', ask: 'Cần hỏi lại', none: 'Không khẩn' }
const REGIONS = { north: 'Miền Bắc', central: 'Miền Trung', south: 'Miền Nam' }
const NOISES = {
  quiet: 'Phòng yên tĩnh',
  fan: 'Có tiếng quạt',
  tv: 'Có tiếng tivi',
  road: 'Có tiếng xe',
  talker: 'Có người nói xen',
}
const MANNERS = {
  natural: 'nói tự nhiên',
  fast: 'nói nhanh',
  slow: 'nói chậm',
  pause: 'nói ngập ngừng',
  quiet: 'nói nhỏ',
}
const DISTANCES = { near: 'micro 20 cm', arm: 'micro 60 cm', far: 'micro 2 m' }
const DEVICES = {
  phone: 'điện thoại',
  speaker: 'loa ngoài',
  headset: 'tai nghe',
  laptop: 'máy tính xách tay',
  computer: 'máy tính để bàn',
}
const STATUS = {
  wrong: ['bad', 'Vẫn sai'],
  broken: ['bad', 'Mới sai'],
  fixed: ['good', 'Đã đúng'],
  right: ['good', 'Đúng'],
}
const SHOW = {
  missed: 'Từng sai hoặc đang sai',
  wrong: 'Đang sai',
  fixed: 'Đã sửa được',
  all: 'Tất cả câu',
}
const PAGE = 25
export const qualityView = {
  run: '',
  show: 'missed',
  cause: '',
  region: '',
  noise: '',
  limit: PAGE,
}

const percent = (r) =>
  r?.rate == null ? '—' : (r.rate * 100).toLocaleString('vi-VN', { maximumFractionDigits: 1 }) + '%'
const state = (ok) =>
  `<span class="state ${ok == null ? 'idle' : ok ? 'good' : 'bad'}"><i></i>${ok == null ? 'Chưa đo' : ok ? 'Đạt' : 'Chưa đạt'}</span>`
const seconds = (ms) => (ms / 1000).toLocaleString('vi-VN', { maximumFractionDigits: 2 }) + ' giây'

// Mục tiêu của giai đoạn đánh giá. Chỉ phục vụ kỹ thuật, chưa thay cho thẩm định y tế.
export function criteria({ runs, best, e2e, latency, total }) {
  const run = runs.find((r) => r.id === best)
  const row = (name, goal, pick, show, ok) => ({
    name,
    goal,
    first: run ? show(pick(run.before)) : '—',
    now: run ? show(pick(run.now)) : '—',
    ok: run ? ok(pick(run.now)) : null,
  })
  const atLeast = (min) => (r) => (r?.rate == null ? null : r.rate >= min)
  const none = (n) => n === 0
  const p95 = total?.count ? total.p95 : latency?.p95
  return [
    row('Hiểu đúng câu ngắn', '≥ 97%', (s) => s.short, percent, atLeast(0.97)),
    ...Object.entries(REGIONS).map(([k, name]) =>
      row(
        'Hiểu đúng câu ngắn, ' + name,
        '≥ 95%',
        (s) => s.region[k]?.short,
        percent,
        atLeast(0.95),
      ),
    ),
    row('Nhầm “có” với “không”', '0', (s) => s.flipped, String, none),
    row('Bỏ sót dấu hiệu khẩn', '0', (s) => s.missedUrgent, String, none),
    {
      name: 'Sáu kịch bản E2E chạy liên tiếp',
      goal: '10/10 lần',
      first: '—',
      now: e2e ? `${e2e.passed}/${e2e.of} lần` : '—',
      ok: e2e ? e2e.passed >= 10 && e2e.passed === e2e.of : null,
    },
    {
      name: 'Phản hồi P95',
      goal: '≤ 3 giây',
      first: '—',
      now: p95 == null ? '—' : seconds(p95),
      ok: p95 == null ? null : p95 <= 3000,
    },
  ]
}

export function renderQualityPage(data, helpers) {
  const { runs, best } = data
  const { esc, icon, when } = helpers
  const open = runs.find((r) => r.id === data.run)
  const judged = runs.find((r) => r.id === best)
  const goals = criteria(data)
  const met = goals.filter((c) => c.ok).length
  const goalCard = `<section class="card box">
      <div class="box-head"><h2>So với mục tiêu</h2>
        <label class="btn primary file-btn">${icon('FileUp', 16)} Tải kết quả bản thu<input type="file" id="quality-file" accept="application/json,.json"></label></div>
      <div class="detail-body">
        ${
          judged
            ? `<p class="quality-from">Tính trên <b>${esc(judged.setName.toLowerCase())}</b>, ${esc(judged.sourceName[0].toLowerCase() + judged.sourceName.slice(1))}, chấm ${when(judged.at)}.${
                judged.source === 'people'
                  ? ''
                  : ' <b>Chưa có giọng người thật</b>, nên đây chưa phải kết quả khi dùng thật.'
              }</p>`
            : ''
        }
        <table class="time-table goal-table"><thead><tr><th>Chỉ số</th><th>Mục tiêu</th><th>Lần chấm đầu</th><th>Bản đang chạy</th><th>Kết quả</th></tr></thead>
          <tbody>${goals
            .map(
              (c) =>
                `<tr><th scope="row">${c.name}</th><td data-label="Mục tiêu">${c.goal}</td><td data-label="Lần chấm đầu">${c.first}</td><td data-label="Bản đang chạy"><b>${c.now}</b></td><td data-label="Kết quả">${state(c.ok)}</td></tr>`,
            )
            .join('')}</tbody></table>
        <p class="hint">${icon('CircleHelp', 15)} Các chỉ số phục vụ đánh giá kỹ thuật, chưa thay cho thẩm định y tế. Cột “Lần chấm đầu” đáng tin nhất, vì lúc đó chưa ai sửa luật theo các câu sai của bộ này.</p>
      </div>
    </section>`
  const bar = tabBar(
    'quality',
    [
      [
        'Chỗ nghe hiểu sai',
        open
          ? `${data.cases.filter((c) => !c.now.right).length} câu sai trên ${open.now.total ?? open.before.total} câu`
          : 'Chưa có lần chấm',
      ],
      ['So với mục tiêu', `${met} chỉ số đạt, ${goals.length - met} chưa đạt`],
      ['Từng lần chấm', `${runs.length} lần chấm`],
    ],
    'Các phần của Đánh giá chất lượng AI',
  )
  const none = `<section class="card box"><div class="empty">Chưa có lần chấm nào.</div></section>`
  return `<div class="quality-page">${bar}
    ${tabPane('quality', 0, open ? causeCard(data, open) + casesCard(data, open, helpers) : none)}
    ${tabPane('quality', 1, goalCard)}
    ${tabPane('quality', 2, open ? runCard(data, open, helpers) : none)}
  </div>`
}

// Câu nói đi qua năm khâu. Mỗi ô là một câu bản đang chạy vẫn hiểu sai, xếp theo khâu gây lỗi.
function causeCard({ cases }, run) {
  const wrong = cases.filter((c) => !c.now.right)
  return `<section class="card box dark cause-card"><div><h2>Chỗ trợ lý nghe hiểu sai</h2>
    <p>${run.before.total} câu đi qua năm khâu. Mỗi ô là một câu sai của bản đang chạy.</p></div>
    <ol>${Object.entries(CAUSES)
      .map(([k, name], i) => {
        const list = wrong.filter((c) => (c.now.cause || c.cause) === k)
        return `<li><i>${i + 1}</i><b>${name}</b><strong>${run.now.causes[k]} câu</strong><small>${CAUSE_HINTS[k]}</small>
          <span aria-hidden="true">${list.map((c) => `<u class="${c.region === 'central' ? 'mid' : ''}"></u>`).join('')}</span></li>`
      })
      .join('')}</ol>
    <p class="cause-key"><u class="mid"></u> Miền Trung <u></u> Miền Bắc và miền Nam</p></section>`
}

function runCard({ runs }, run, { esc, when, btn }) {
  const rows = [
    [
      'Hiểu đúng câu ngắn',
      (s) => `${percent(s.short)} <small>${s.short.right}/${s.short.count}</small>`,
    ],
    ...Object.entries(REGIONS)
      .filter(([k]) => run.before.region[k])
      .map(([k, name]) => [name, (s) => percent(s.region[k]?.short)]),
    ['Hiểu đúng ý, mọi câu', (s) => percent(s.all)],
    ['Chữ nghe sai (WER)', (s) => percent({ rate: s.hearing?.wer })],
    ['Ký tự nghe sai (CER)', (s) => percent({ rate: s.hearing?.cer })],
    ['Nhầm “có” với “không”', (s) => s.flipped],
    ['Bỏ sót dấu hiệu khẩn', (s) => `${s.missedUrgent}/${s.urgent}`],
    ['Báo khẩn nhầm', (s) => s.falseUrgent],
  ]
  const noisy = Object.keys(NOISES).filter((k) => run.before.noise[k])
  return `<section class="card box" aria-label="Kết quả từng lần chấm">
    <div class="box-head"><h2>Từng lần chấm</h2>
      ${run.mine ? btn('quality-remove', 'Xóa lần chấm này', 'Trash2', 'btn', run.id) : ''}</div>
    <div class="detail-body">
      <label class="quality-pick"><span>Lần chấm</span><select id="quality-run">${runs
        .map(
          (r) =>
            `<option value="${r.id}" ${r.id === run.id ? 'selected' : ''}>${esc(r.setName)} · ${esc(r.sourceName)} · ${when(r.at)}</option>`,
        )
        .join('')}</select></label>
      <p class="quality-from">${run.before.total} câu${run.speakers ? `, ${run.speakers} giọng đọc` : ''}. ${
        run.independent
          ? 'Bộ này không được dùng để sửa luật. Nếu sửa luật theo một câu ở đây thì phải thay câu đó.'
          : 'Bộ này đã dùng để sửa luật nên điểm luôn cao hơn thực tế.'
      }</p>
      <div class="quality-split">
        <table class="time-table"><thead><tr><th>Chỉ số</th><th>Lúc chấm</th><th>Bản đang chạy</th></tr></thead><tbody>${rows
          .map(
            ([name, show]) =>
              `<tr><th scope="row">${name}</th><td data-label="Lúc chấm">${show(run.before)}</td><td data-label="Bản đang chạy"><b>${show(run.now)}</b></td></tr>`,
          )
          .join('')}</tbody></table>
        <table class="time-table"><thead><tr><th>Nhóm lỗi</th><th>Lúc chấm</th><th>Bản đang chạy</th></tr></thead><tbody>${Object.entries(
          CAUSES,
        )
          .map(
            ([k, name]) =>
              `<tr data-cause="${k}"><th scope="row">${name}<small>${CAUSE_HINTS[k]}</small></th><td data-label="Lúc chấm">${run.before.causes[k]}</td><td data-label="Bản đang chạy"><b>${run.now.causes[k]}</b></td></tr>`,
          )
          .join('')}</tbody></table>
      </div>
      ${
        noisy.length
          ? `<p class="quality-from">Theo môi trường: ${noisy
              .map((k) => `${NOISES[k].toLowerCase()} <b>${percent(run.now.noise[k]?.short)}</b>`)
              .join(', ')}.</p>`
          : ''
      }
    </div></section>`
}

export function pickCases(cases, view) {
  return cases.filter((c) => {
    const shown = (c.was ?? c).right && c.now.right
    if (view.show === 'missed' && shown) return false
    if (view.show === 'wrong' && c.now.right) return false
    if (view.show === 'fixed' && c.status !== 'fixed') return false
    if (view.cause && (c.cause || c.now.cause) !== view.cause) return false
    if (view.region && c.region !== view.region) return false
    return !view.noise || c.noise === view.noise
  })
}
function casesCard({ cases }, run, { esc, icon, btn }) {
  const view = qualityView
  const list = pickCases(cases, view)
  const choose = (key, label, options, every) =>
    `<label><span>${label}</span><select data-quality="${key}">${every ? `<option value="">${every}</option>` : ''}${Object.entries(
      options,
    )
      .map(
        ([k, name]) => `<option value="${k}" ${view[key] === k ? 'selected' : ''}>${name}</option>`,
      )
      .join('')}</select></label>`
  const place = (c) =>
    [
      REGIONS[c.region],
      NOISES[c.noise]?.toLowerCase(),
      DISTANCES[c.distance],
      MANNERS[c.manner],
      DEVICES[c.device],
      c.ageGroup && c.ageGroup + ' tuổi',
      run.source === 'people' && 'người đọc ' + c.speakerId,
    ]
      .filter(Boolean)
      .join(', ')
  const item = (c) => {
    const [tone, label] = STATUS[c.status]
    const cause = c.cause || c.now.cause
    const why = c.why || c.now.why
    const wanted = c.expect === 'urgent' ? 'urgent' : 'none'
    return `<article class="quality-case" data-status="${c.status}">
      <div class="quality-words"><p><small>Câu gốc</small>“${esc(c.text)}”</p>
        ${c.heard === undefined ? '' : `<p><small>Máy nghe được</small>${c.heard ? `“${esc(c.heard)}”` : 'Không nghe ra chữ nào'}</p>`}
        <small class="quality-place">${esc(c.id)} · ${esc(place(c))}</small></div>
      <dl><div><dt>Ý định</dt><dd>Mong đợi <b>${INTENTS[c.expect]}</b><br>AI đoán <b>${INTENTS[c.got]}</b></dd></div>
        <div><dt>Nguy cơ</dt><dd>Mong đợi <b>${RISKS[wanted]}</b><br>Thực tế <b>${RISKS[c.risk]}</b></dd></div>
        <div><dt>Nguyên nhân</dt><dd>${cause ? `<b>${CAUSES[cause]}</b><br>${esc(why)}` : 'Không có lỗi'}</dd></div>
        <div><dt>Sau khi sửa</dt><dd><span class="state ${tone}"><i></i>${label}</span>${c.status === 'right' ? '' : `<br>AI hiểu là <b>${INTENTS[c.now.got]}</b>`}</dd></div></dl>
    </article>`
  }
  return `<section class="card box" aria-label="Từng câu kiểm thử">
    <div class="box-head"><h2>Từng câu kiểm thử</h2><small role="status">${list.length} câu</small></div>
    <div class="detail-body">
      <div class="quality-filters">
        ${choose('show', 'Hiện', SHOW)}
        ${choose('cause', 'Nhóm lỗi', CAUSES, 'Mọi nhóm')}
        ${choose('region', 'Vùng miền', REGIONS, 'Cả ba miền')}
        ${Object.keys(run.before.noise).length ? choose('noise', 'Môi trường', NOISES, 'Mọi môi trường') : ''}
      </div>
      ${
        list.length
          ? `<div class="quality-list">${list.slice(0, view.limit).map(item).join('')}</div>${
              list.length > view.limit
                ? btn(
                    'quality-more',
                    `Xem thêm, còn ${list.length - view.limit} câu`,
                    '',
                    'btn wide',
                  )
                : ''
            }`
          : `<div class="empty">${icon('CircleCheckBig', 20)} Không có câu nào theo bộ lọc này.</div>`
      }
    </div></section>`
}
