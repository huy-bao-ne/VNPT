// Các phân hệ mở rộng trên cổng CareLoop. Bác sĩ dùng lịch gọi, phác đồ và đơn thuốc.
// Quản trị viên dùng ca trực, kho dữ liệu, dịch vụ VNPT và đo kiểm:
// 1. Lịch gọi định kỳ & 4 bậc gọi nhỡ (S1) + Thông báo kiểm quyền (S6)
// 2. Kho dữ liệu tách biệt D1/D2, kho ghi âm mã hóa AES-256-GCM (D3/C3) & Nhật ký kiểm toán (G2/R1)
// 3. Quản trị phác đồ lâm sàng & lịch trực (C4)
// 4. Đo kiểm trực tiếp bộ 450 câu 3 miền, độ trễ chạy nháp (O1/O2) & Ma trận 27 thành phần

import { tabBar, tabPane } from './frame.js'

const initials = (name) =>
  name
    .trim()
    .split(/\s+/)
    .slice(-2)
    .map((w) => w[0])
    .join('')
// Một con số kèm nhãn và ghi chú, dùng ở đầu các trang.
const tile = (label, value, note, tone = '') =>
  `<div class="tile ${tone}"><span>${label}</span><b>${value}</b><small>${note}</small></div>`

export function renderSchedulePage(ctx, helpers, ui = {}) {
  const { esc, icon, btn, when, pid, code } = helpers
  const s = ctx.summary
  const buckets = ctx.callBuckets || {
    activeNow: { count: 0, items: [] },
    waitingHuman: { count: 0, items: [] },
    needToCall: { count: 0, items: [] },
    missed: { count: 0, items: [] },
    completed: { count: 0, items: [] },
  }
  const activeFilter = ctx.bucket || ''
  const stateBadge = (st, it) => {
    if (it?.activeCallId) return '<span class="pill p2"><i></i>Đang gọi AI</span>'
    if (it?.openCase)
      return `<span class="pill ${it.openCase.priority === 0 ? 'p0' : 'p1'}"><i></i>Chờ bác sĩ</span>`
    if (it.lastPhase === 'failed') return '<span class="pill p1"><i></i>Chưa xác minh</span>'
    if (st === 'retry' || st === 'escalating')
      return '<span class="pill p1"><i></i>Bỏ lỡ · Gọi nhắc S1</span>'
    if (st === 'case_opened') return '<span class="pill p0"><i></i>Đủ 4 bậc nhắc S1</span>'
    if (st === 'due_soon') return '<span class="pill p1"><i></i>Sắp vơi thuốc A6</span>'
    if (it.bucket === 'needToCall') return '<span class="pill p1"><i></i>Đến lịch gọi</span>'
    return '<span class="pill p2"><i></i>Ổn định</span>'
  }

  const pages = Math.max(1, Math.ceil(ctx.total / (ctx.limit || 30)))
  const pager =
    pages <= 1
      ? ''
      : `<nav class="sched-pager" aria-label="Trang lịch gọi">
    ${ctx.current > 1 ? btn('schedulePage', 'Trước', 'ChevronLeft', 'link', ctx.current - 1) : '<span></span>'}
    <span>Trang ${ctx.current} / ${pages} · ${(ctx.current - 1) * (ctx.limit || 30) + 1}–${Math.min(ctx.total, ctx.current * (ctx.limit || 30))} trên ${ctx.total}</span>
    ${ctx.current < pages ? btn('schedulePage', 'Tiếp', 'ChevronRight', 'link', ctx.current + 1) : '<span></span>'}
  </nav>`

  const filterChips = [
    ['', `Tất cả (${ctx.matched ?? s.totalPatients})`],
    ['missed', `Bỏ lỡ S1 (${buckets.missed.count})`],
    ['waitingHuman', `Chờ gặp bác sĩ (${buckets.waitingHuman.count})`],
    ['needToCall', `Cần gọi / Vơi thuốc (${buckets.needToCall.count})`],
    ['activeNow', `Đang gọi AI (${buckets.activeNow.count})`],
    ['completed', `Đã ổn định (${buckets.completed.count})`],
  ]

  const picked = ctx.items.find((x) => x.personId === ctx.pickedId) || ctx.items[0] || null
  const answerRate = picked?.totalCalls
    ? Math.round((picked.answeredCalls / picked.totalCalls) * 100)
    : null
  const s1Steps = [
    [1, 'Bậc 1 · Gọi lại 15–30p'],
    [2, 'Bậc 2 · 60p + SMS'],
    [3, 'Bậc 3 · Nhắn người thân'],
    [4, 'Bậc 4 · Báo bác sĩ'],
  ]

  const rightHtml = picked
    ? `<section class="card box dark call-who">
          <h2>Chi tiết cuộc gọi &amp; Lịch sử trò chuyện</h2>
          <div class="hero-top">
            <span class="avatar" aria-hidden="true">${esc(initials(picked.name))}</span>
            <div class="hero-name">
              <div><b>${esc(picked.name)}</b><span class="mono">${pid(picked.personId)}</span></div>
              <p>${esc(picked.condition)} · Nhịp gọi <b>${esc(picked.cadenceLabel)}</b> · ${picked.mode === 'extended' ? 'Thiết bị G2' : 'Điện thoại phổ thông'}</p>
              ${stateBadge(picked.state, picked)}
            </div>
          </div>
          <div class="actions">
            ${picked.activeCallId ? btn('call', 'Xem cuộc gọi đang diễn ra', 'PhoneCall', 'btn primary', picked.activeCallId) : btn('start', 'Gọi cho bác ngay', 'PhoneOutgoing', 'btn primary', picked.personId)}
            ${btn('person', 'Mở bệnh án 12 tháng', 'UserRound', 'btn', picked.personId)}
            <a class="btn" href="/patient?person=${picked.personId}" target="_blank" rel="noopener">${icon('PhoneCall', 15)} Điện thoại bác này ↗</a>
          </div>
        </section>
        ${
          picked.openCase
            ? `<div class="sched-case-banner">
                <div>
                  <b>${icon('Headphones', 17)} Đang chờ bác sĩ hỗ trợ (${code(picked.openCase.id)})</b>
                  <p>${esc(picked.openCase.issue)}${picked.openCase.quote ? ` — “${esc(picked.openCase.quote)}”` : ''}</p>
                </div>
                ${btn('focus', 'Mở ca xử lý', 'ArrowRight', 'btn primary', picked.openCase.id)}
              </div>`
            : ''
        }
        <section class="card box">
          <h2>Số cuộc gọi và thuốc</h2>
          <div class="tiles">
            ${tile('Tổng đã gọi', picked.totalCalls, 'lượt gọi AI')}
            ${tile('Đã nghe máy', picked.answeredCalls, answerRate != null ? `Tỷ lệ ${answerRate}%` : 'Chưa có lượt', 'ok')}
            ${tile('Bỏ lỡ (S1)', picked.missedTotal, picked.missedStreak ? `Chuỗi ${picked.missedStreak} lần liên tiếp` : 'Không bỏ lỡ gần đây', picked.missedTotal ? 'warn' : '')}
            ${tile('Thuốc ước tính', picked.estimatedPillsLeft != null ? '~' + picked.estimatedPillsLeft + ' v' : '—', picked.lowMed ? 'Sắp vơi trước hẹn' : 'Đủ tới tái khám', picked.lowMed ? 'low' : '')}
          </div>
        </section>
        <section class="card box grow">
          <div class="box-head"><h2>Trò chuyện và gọi nhắc</h2>
          ${tabBar(
            'calls',
            [
              ['Trò chuyện', String(picked.recentCalls?.length || 0)],
              [
                'Gọi nhắc S1, thông báo S6',
                picked.missedStreak ? String(picked.reminderStage) : '',
              ],
            ],
            'Trò chuyện và gọi nhắc',
            'seg',
          )}</div>
          ${tabPane(
            'calls',
            0,
            `<div><h3>Lịch sử trò chuyện của bác (${picked.recentCalls?.length || 0} cuộc gần nhất)</h3>
            <small>Bấm vào từng cuộc để xem nguyên văn hội thoại</small></div>
            <div class="patient-convo-list">
          ${
            picked.recentCalls?.length
              ? picked.recentCalls
                  .map(
                    (
                      rc,
                    ) => `<button type="button" class="convo-card mood-${esc(rc.mood)}" data-do="call" data-id="${rc.id}">
                      <div class="between">
                        <b>${esc(rc.dayLabel)} · ${esc(rc.timeLabel)} <small class="mono">#${rc.id}${rc.parent ? ' · Gọi lại' : ' · Định kỳ'}</small></b>
                        <span class="diary-pill mood-${esc(rc.mood)}"><i></i>${esc(rc.moodLabel)}</span>
                      </div>
                      <p class="convo-summary">${esc(rc.aiSummary)}</p>
                      ${
                        rc.quotes?.length
                          ? `<div class="convo-quotes">${rc.quotes
                              .slice(0, 2)
                              .map((q) => `<span>“${esc(q)}”</span>`)
                              .join('')}</div>`
                          : ''
                      }
                    </button>`,
                  )
                  .join('')
              : '<div class="empty">Chưa có lịch sử trò chuyện nào với bác này. Bấm “Gọi cho bác ngay” để bắt đầu.</div>'
          }
        </div>`,
          )}
          ${tabPane(
            'calls',
            1,
            `<div class="between"><h3>Theo dõi bỏ lỡ &amp; 4 bậc gọi nhắc S1</h3>
              <small>${picked.missedStreak ? `Đang ở bậc ${picked.reminderStage}/4` : 'Đang nghe máy đều'}</small></div>
            <ol class="s1-steps">${s1Steps
              .map(
                ([n, label]) =>
                  `<li class="${picked.reminderStage >= n ? 'hit' : ''}"><i>${n}</i><span>${esc(label)}</span></li>`,
              )
              .join('')}</ol>
            <p class="s1-next-note"><span><b>Hành động kế tiếp:</b> ${esc(picked.nextAction)}</span>
              ${picked.lastCallAt ? `<small>Cuộc gần nhất: ${when(picked.lastCallAt)}</small>` : ''}</p>
            <details class="outbox-drawer">
          <summary>${icon('Bell', 14)} Nhật ký thông báo S6 (Outbox · ${ctx.notifications.length} mục gần đây)</summary>
          <div class="audit-list">
            ${
              ctx.notifications.length
                ? ctx.notifications
                    .slice(0, 8)
                    .map(
                      (n) => `<div class="audit-item">
                        <div class="between"><b>${esc(n.channel)} → ${esc(n.recipient)}</b><small>${when(n.at)}</small></div>
                        <p>${esc(n.message)}</p>
                      </div>`,
                    )
                    .join('')
                : '<div class="empty">Chưa có thông báo Outbox phát sinh.</div>'
            }
          </div>
        </details>`,
          )}
        </section>`
    : '<section class="card box"><div class="empty">Chọn một bệnh nhân bên trái để xem số cuộc gọi, bỏ lỡ S1 và lịch sử trò chuyện chi tiết.</div></section>'

  return `
    <section class="metrics">
      <div class="card metric"><span class="metric-label"><span>${icon('Users', 18)}</span>Quy mô theo dõi</span><span class="metric-value">${s.totalPatients}<small class="sub-stat">${s.closeFollowCount} sát · ${s.stableCount} ổn định</small></span></div>
      <div class="card metric m1"><span class="metric-label"><span>${icon('ClockAlert', 18)}</span>Đang bỏ lỡ / Gọi nhắc S1</span><span class="metric-value">${buckets.missed.count}<small class="sub-stat">${s.lowMedCount} hồ sơ sắp vơi thuốc A6</small></span></div>
      <div class="card metric m2"><span class="metric-label"><span>${icon('Headphones', 18)}</span>Chờ gặp bác sĩ</span><span class="metric-value">${buckets.waitingHuman.count}<small class="sub-stat">${buckets.activeNow.count} đang trò chuyện với AI</small></span></div>
      <div class="card metric m3"><span class="metric-label"><span>${icon('Timer', 18)}</span>Giờ công gọi / tuần</span><span class="metric-value">${s.careloopHoursWeek}h<small class="sub-stat">Thay cho ${s.manualHoursWeek}h gọi tay (-${s.hoursSavedPct}%)</small></span></div>
    </section>

    <div class="sched-toolbar card">
      <form id="schedule-search" class="sched-search">
        <label>${icon('Search', 17)}<input id="schedule-query" type="search" autocomplete="off" maxlength="80" aria-label="Tên hoặc mã hồ sơ" placeholder="Tìm tên bệnh nhân hoặc mã NB-0001…" value="${esc(ui.query || '')}"></label>
        <button class="btn" type="submit">Tìm</button>
        ${ui.query ? btn('sched-clear', 'Xóa tìm', 'X', 'link') : ''}
        ${btn('vncallbot', 'Xem trước lịch VNPT vnCallbot', 'PhoneForwarded', 'btn')}
      </form>
      <div class="sched-filter-chips" role="group" aria-label="Lọc nhanh theo trạng thái gọi của bệnh nhân">
        ${filterChips
          .map(
            ([key, label]) =>
              `<button type="button" class="prio-chip ${activeFilter === key ? 'active' : ''}" data-do="sched-bucket" data-id="${key}" aria-pressed="${activeFilter === key}">${esc(label)}</button>`,
          )
          .join('')}
      </div>
    </div>

    <div class="calls-grid">
      <section class="card box queue">
        <div>
          <h2><span>Lịch gọi định kỳ &amp; Gọi nhắc S1</span> <span class="count">${ctx.total}</span></h2>
          <small>Theo từng bệnh nhân</small>
        </div>
        <div class="table-wrap">
          ${!ctx.total ? '<div class="empty">Không có hồ sơ bệnh nhân nào khớp bộ lọc hiện tại.</div>' : ''}
          ${ctx.items
            .map(
              (
                it,
              ) => `<button type="button" class="sched-person-row ${picked?.personId === it.personId ? 'active' : ''}" data-do="sched-pick" data-id="${it.personId}">
                <span class="avatar" aria-hidden="true">${esc(initials(it.name))}</span>
                <span class="sched-p-main">
                  <b>${esc(it.name)} <span class="mono">${pid(it.personId)}</span></b>
                  <small>${esc(it.condition)} · ${esc(it.cadenceLabel)}</small>
                  <span class="sched-p-counts">${stateBadge(it.state, it)}
                    <span>Đã gọi <b>${it.totalCalls}</b> · Nghe <b>${it.answeredCalls}</b></span>
                    <span class="${it.missedTotal ? 'danger' : ''}">Bỏ lỡ <b>${it.missedTotal}</b>${it.missedStreak ? ` (bậc ${it.reminderStage})` : ''}</span></span>
                </span>
              </button>`,
            )
            .join('')}
        </div>
        ${pager}
      </section>
      <div class="stack schedule-details">
        ${rightHtml}
      </div>
    </div>`
}

export function renderVaultPage(ctx, helpers) {
  const { esc, icon, btn, when, code } = helpers
  const st = ctx.storeCounts
  const store = (symbol, name, value, note) =>
    `<div><i>${icon(symbol, 20)}</i><b>${name}</b><strong>${value}</strong><small>${note}</small></div>`
  return `
    ${tabBar(
      'vault',
      [
        ['Ba kho và khóa ghi âm', `${st.d3ActiveKeys} khóa đang giữ, ${st.d3ShreddedKeys} đã hủy`],
        ['Nhật ký kiểm toán', `${st.audits} dòng, chỉ thêm không sửa`],
      ],
      'Các phần của Bảo mật và ghi âm',
    )}
    ${tabPane(
      'vault',
      0,
      `<section class="card box dark"><h2>Ba kho tách rời</h2>
        <div class="stores">
          ${store('UserRound', 'Kho D1 · Danh tính', st.d1Records, 'Tách rời kho sức khỏe')}
          ${store('HeartPulse', 'Kho D2 · Ẩn danh', st.d2Records, 'Chỉ nối bằng pseudoId')}
          ${store('ShieldCheck', 'Kho D3 · Ghi âm AES', `${st.d3ActiveKeys}/${st.d3Clips}`, `Đã hủy ${st.d3ShreddedKeys} khóa C3`)}
          ${store('Siren', 'Gói RAM phiên (R1/S4)', ctx.s4RamVault.activeInRam, `Đã xóa sạch ${ctx.s4RamVault.erasedOnHangup + ctx.s4RamVault.releasedOnTake} gói`)}
        </div></section>
      <section class="card box">
        <h2>Kho ghi âm mã hóa D3 & Kho khóa C3 (AES-256-GCM · ổ đĩa máy chủ)</h2>
        <p class="hint">Mỗi đoạn âm thanh mã hóa bằng một khóa 256-bit riêng (hạn lưu 30 ngày theo Luật 91/2025/QH15 Điều 14). Hệ thống tự động quét hủy khóa &amp; xóa tệp quá hạn mỗi giờ; bấm <b>Hủy khóa C3</b> để hủy ngay lập tức. Chỉ bác sĩ được nghe, từ ca của người bệnh.</p>
        <div class="clip-list">
            ${
              ctx.clips.length
                ? ctx.clips
                    .map(
                      (c) => `<div class="clip-row">
                        <div>
                          <b><span class="mono">${esc(c.clipId)}</span> · Hồ sơ ẩn danh <span class="mono">${esc(c.pseudoId)}</span></b>
                          <small>${c.caseId ? code(c.caseId) + ' · ' : ''}${esc(c.algorithm)} · ${c.encryptedBytes} bytes · Hết hạn ${when(c.expiresAt)}</small>
                        </div>
                        <div class="actions">
                          ${
                            c.destroyedAt
                              ? '<span class="pill p0"><i></i>Đã hủy khóa C3</span>'
                              : `<small>${c.origin === 'microphone' ? 'Bản ghi micro' : 'Âm mẫu'}</small>${btn('shredclip', 'Hủy khóa C3', 'X', 'btn urgent', c.clipId)}`
                          }
                        </div>
                      </div>`,
                    )
                    .join('')
                : '<div class="empty">Chưa có tệp ghi âm mã hóa</div>'
            }
        </div>
      </section>
      <section class="card box retention">
        <div class="box-head"><h2>Chính sách lưu trữ và xóa dữ liệu</h2><span class="count">Tự quét mỗi giờ</span></div>
        <table class="time-table"><thead><tr><th>Dữ liệu</th><th>Thời hạn</th><th>Khi hết hạn</th></tr></thead>
        <tbody>${ctx.retention.map((r) => `<tr><th scope="row">${esc(r.name)}</th><td data-label="Thời hạn">${r.days ? r.days + ' ngày' : 'Không tự xóa'}</td><td data-label="Khi hết hạn">${esc(r.how)}</td></tr>`).join('')}</tbody></table>
        <p class="hint">Bác sĩ xóa dữ liệu của một người bệnh ngay trong hồ sơ khi người đó rút đồng ý. Mỗi lần xóa được ghi vào nhật ký kiểm toán bằng mã ẩn danh.</p>
      </section>`,
    )}
    ${tabPane(
      'vault',
      1,
      `<section class="card box">
        <div class="box-head"><h2>Nhật ký kiểm toán G2 / R1 <span class="count">${st.audits}</span></h2>
          <div class="facts-line">
            <small>Outbox N1: <b>${ctx.outboxStats.dispatched}</b> đã phát · <b>${ctx.outboxStats.pending}</b> đang chờ</small>
            <small>JWT G2 đã cấp: <b>${ctx.tokens.jwtIssued}</b></small></div></div>
        <div class="audit-list">
            ${ctx.audits
              .slice(0, 18)
              .map(
                (a) => `<div class="audit-item">
                  <div class="between"><b>${esc(a.action)} · <span class="mono">${esc(a.target)}</span></b><small>${when(a.at)}</small></div>
                  <p>${esc(a.detail)}</p>
                  <small class="mono">${esc(a.actor)} (${esc(a.role)}) · quyền ${esc(a.scope)}</small>
                </div>`,
              )
              .join('')}
        </div>
      </section>`,
    )}`
}

// Thanh ngưỡng tâm thu: xanh là vùng an toàn, vàng là ngoài vùng, cam mở ca ưu tiên, đỏ báo khẩn.
function bandBar(p) {
  const lo = p.urgentSysMin - 25
  const hi = p.urgentSysMax + 25
  const at = (v) => ((v - lo) / (hi - lo)) * 100
  const marks = [p.urgentSysMin, p.alertSysMin, p.safeSysMin, p.safeSysMax, p.alertSysMax, p.urgentSysMax] // prettier-ignore
  const tones = ['urgent', 'act', 'watch', 'stable', 'watch', 'act', 'urgent']
  const edges = [lo, ...marks, hi]
  return `<div class="band" aria-hidden="true"><div>${tones
    .map(
      (tone, i) =>
        `<i class="${tone}" style="width:${at(edges[i + 1]) - at(edges[i])}%">${tone === 'stable' ? `An toàn ${p.safeSysMin} đến ${p.safeSysMax}` : ''}</i>`,
    )
    .join('')}</div>${marks.map((m) => `<span style="left:${at(m)}%">${m}</span>`).join('')}</div>`
}

export function renderGovernancePage(ctx, helpers) {
  const { esc, icon, btn } = helpers
  const r = ctx.roster
  const duty = [
    ['Bác sĩ trực chính', r.primaryDoctor],
    ['Bác sĩ dự phòng (sau 45 giây)', r.backupDoctor],
    ['Trạm y tế phối hợp', r.healthStation],
    ['Đường dây nóng', r.hospitalHotline],
  ]
  return `
    ${tabBar(
      'rules',
      [
        ['Ngưỡng và bộ câu hỏi', `${ctx.protocols.length} nhóm bệnh`],
        [
          'Dấu hiệu và mức nguy cơ',
          `${ctx.risk.symptoms.length} dấu hiệu, ${ctx.risk.levels.length} mức`,
        ],
      ],
      'Các phần của Phác đồ',
    )}
    ${tabPane(
      'rules',
      0,
      `<section class="card box">
        <h2>Bộ câu hỏi & Ngưỡng cảnh báo lâm sàng có phiên bản (C4)</h2>
        <p class="hint">Bệnh viện mở rộng sang nhóm bệnh mới bằng cách duyệt thêm bộ câu hỏi (cho <b>A1/A2</b>) và ngưỡng cảnh báo (cho <b>S2/S3</b>) mà không phải huấn luyện lại mô hình.</p>
        ${tabBar(
          'proto',
          ctx.protocols.map((p) => [esc(p.disease)]),
          'Nhóm bệnh',
          'seg wide-seg',
        )}
      </section>
      ${ctx.protocols
        .map((p, i) =>
          tabPane(
            'proto',
            i,
            `<section class="card box dark">
              <div class="box-head"><div><h2>Ngưỡng huyết áp tâm thu: ${esc(p.disease)}</h2>
                <small><span class="mono">${esc(p.code)}</span> (v${esc(p.version)}) · Duyệt bởi ${esc(p.approvedBy)} · Cập nhật ${esc(p.updatedAt)}</small></div>
                ${btn('editproto', 'Điều chỉnh ngưỡng', 'SlidersHorizontal', 'btn', p.code)}</div>
              ${bandBar(p)}
              <div class="band-facts">
                <div><small>Vùng khóa mốc (21 lần đầu)</small><b>${p.safeSysMin}–${p.safeSysMax} mmHg</b></div>
                <div><small>Ngưỡng mở ca ưu tiên</small><b>≥ ${p.alertSysMax} mmHg</b></div>
                <div><small>Ngưỡng khẩn & CUSUM</small><b>≥ ${p.urgentSysMax} · h=${p.cusumH}</b></div>
              </div></section>
            <section class="card box"><h2>Câu trợ lý hỏi</h2>
              <ol class="q-list">${p.questions.map((q) => `<li>“${esc(q)}”</li>`).join('')}</ol></section>`,
          ),
        )
        .join('')}
      <section class="card box soft"><h2>Ca trực hiện tại</h2>
        <div class="fact-row">${duty.map(([name, value]) => `<div><small>${name}</small><b>${esc(value || 'Chưa đặt')}</b></div>`).join('')}</div>
        <p class="hint">Quản trị viên cập nhật ca trực và đầu số.</p></section>`,
    )}
    ${tabPane(
      'rules',
      1,
      `<div class="duo"><section class="card box">
          <h2>Dấu hiệu và bệnh nền liên quan (${ctx.risk.symptoms.length})</h2>
          <table class="time-table"><thead><tr><th>Dấu hiệu</th><th>Khi đứng riêng</th><th>Lên mức can thiệp khi có bệnh nền</th></tr></thead><tbody>
            ${ctx.risk.symptoms.map((s) => `<tr><th scope="row">${esc(s.label)}</th><td data-label="Khi đứng riêng">${esc(s.level)}</td><td data-label="Lên mức can thiệp khi có">${esc(s.relatedLabel || '—')}</td></tr>`).join('')}
          </tbody></table></section>
        <section class="card box risk-criteria">
          <div class="box-head"><h2>Tiêu chí phân loại nguy cơ</h2><span class="count">${esc(ctx.risk.version)}</span></div>
          <p class="load-notice">${icon('TriangleAlert', 16)}<span>Bản nháp cho hồ sơ mẫu. Cần chuyên gia y tế thẩm định trước khi dùng với bệnh nhân thật.</span></p>
          ${[...ctx.risk.levels]
            .reverse()
            .map(
              (l) =>
                `<div class="risk-rule"><span class="risk-tag risk-${esc(l.key)}"><i></i>${esc(l.label)}</span><p>${esc(l.rule)}</p></div>`,
            )
            .join('')}
        </section></div>`,
    )}`
}

export function renderRosterPage(ctx, helpers) {
  const { esc, icon } = helpers
  const r = ctx.roster
  const field = (name, label, max) =>
    `<label>${label}<input name="${name}" value="${esc(r[name] || '')}" required maxlength="${max}"></label>`
  const step = (symbol, at, who, note) =>
    `<li><i>${icon(symbol, 18)}</i><small>${at}</small><b>${esc(who)}</b><span>${note}</span></li>`
  return `
    ${tabBar(
      'roster',
      [
        ['Lịch trực và tên cuộc gọi', `Trực chính: ${esc(r.primaryDoctor || 'chưa đặt')}`],
        ['Giám sát cuộc gọi trên web', `${ctx.monitor.length} mốc`],
      ],
      'Các phần của Ca trực',
    )}
    <form id="roster-form" class="gov-form roster-page">
      ${tabPane(
        'roster',
        0,
        `<section class="card box dark"><h2>Thứ tự báo ca khẩn</h2>
          <ol class="ladder">
            ${step('Siren', 'Giây 0', r.primaryDoctor || 'Chưa đặt', 'Bác sĩ trực chính nhận cảnh báo')}
            ${step('Users', `Giây ${esc(r.backupEscalateSec || 45)}`, r.backupDoctor || 'Chưa đặt', `Bác sĩ dự phòng và ${esc(r.healthStation || 'trạm y tế')}`)}
          </ol></section>
        <div class="duo"><section class="card box">
          <h2>Lịch trực & Hiển thị tên cuộc gọi (Voice Brandname)</h2>
          <div class="form-grid">
            ${field('facilityName', 'Tên đơn vị y tế', 100)}
            ${field('voiceBrandname', 'Tên hiển thị Voice Brandname (G1)', 40)}
            ${field('callerNumber', 'Số cố định người bệnh lưu sẵn', 40)}
            ${field('primaryDoctor', 'Bác sĩ trực chính (nhận ca S4/S5)', 80)}
            ${field('backupDoctor', 'Bác sĩ dự phòng', 80)}
            <label>Chuyển ca khẩn cho dự phòng sau (giây)<input name="backupEscalateSec" type="number" min="15" max="300" step="1" value="${esc(r.backupEscalateSec || 45)}" required></label>
            ${field('healthStation', 'Trạm y tế phối hợp địa bàn', 80)}
            ${field('hospitalHotline', 'Đường dây nóng bệnh viện', 40)}
          </div></section>
          <section class="card box soft phone-peek"><h2>Trên máy người bệnh</h2>
            <div aria-hidden="true"><img src="/logo.svg" alt=""><b>${esc(r.voiceBrandname || '')}</b><span>${esc(r.callerNumber || '')}</span><small>${esc(r.facilityName || '')}</small>
              <p><i>${icon('PhoneOff', 20)}</i><i>${icon('Phone', 20)}</i></p></div></section></div>`,
      )}
      ${tabPane(
        'roster',
        1,
        `<fieldset class="card box monitor-form"><legend class="sr-only">Giám sát cuộc gọi trên web</legend>
          <h2 aria-hidden="true">Giám sát cuộc gọi trên web</h2>
          <p>Ngưỡng bản thử, cần chuyên gia y tế thẩm định trước khi dùng thật. Cảnh báo khẩn luôn gửi ngay, không chờ các mốc này.</p>
          <div class="form-grid">${ctx.monitor
            .map(
              (m) =>
                `<label>${esc(m.label)} ${m.key === 'callbackMax' ? '(lần)' : '(giây)'}<input name="${m.key}" type="number" min="${m.min}" max="${m.max}" step="1" value="${m.value}" required></label>`,
            )
            .join('')}</div></fieldset>`,
      )}
      <button class="btn primary wide" type="submit">${icon('Check', 17)} Lưu cấu hình ca trực</button>
    </form>`
}

export function renderBenchmarkPage(ctx, helpers) {
  const { esc, icon, btn } = helpers
  const rep = ctx.report
  const reg = rep?.s2Urgent.byRegion
  const tel = ctx.telemetry
  const ds = ctx.datasetsCatalog?.datasets || []
  const groups = [...new Set(ctx.architecture.map((a) => a.group))]
  const map = (action) => `<section class="card box dark">
      <div class="box-head"><h2>Ma trận 27 thành phần chức năng (4 khối chạy MVP)</h2><div class="actions">${action}</div></div>
      <div class="arch">${groups
        .map(
          (g) =>
            `<div><h3>${esc(g)}</h3><ul>${ctx.architecture
              .filter((a) => a.group === g)
              .map(
                (a) =>
                  `<li class="arch-row" title="${esc([a.block, a.mode].filter(Boolean).join(' · '))}"><span class="arch-code">${esc(a.code)}</span><span><b>${esc(a.name)}</b><small>${esc([a.block, a.mode].filter(Boolean).join(' · '))}</small></span></li>`,
              )
              .join('')}</ul></div>`,
        )
        .join('')}</div></section>`
  if (!rep)
    return `<section class="card box"><p class="hint">Chưa chạy đo kiểm trong phiên này. Bạn có thể xem kho dữ liệu trước. Phép đo thủ công chỉ đánh giá các luật và mô phỏng trên máy.</p></section>
      ${map(btn('go', 'Kho dữ liệu', 'FileText', 'btn', 'datasets') + btn('rerunbench', 'Chạy đo kiểm cục bộ', 'Activity', 'btn primary'))}`
  const line = (symbol, name, value) =>
    `<tr><th scope="row">${icon(symbol, 16)} ${name}</th><td data-label="Kết quả"><b>${value}</b></td></tr>`
  return `
    <section class="tiles wide-tiles">
      ${tile('450 câu 3 miền (S2)', `${rep.s2Urgent.urgentTotal - rep.s2Urgent.urgentMissed}/${rep.s2Urgent.urgentTotal}`, `Bỏ sót ${rep.s2Urgent.urgentMissed} · Báo nhầm ${rep.s2Urgent.falseAlarms}/${rep.s2Urgent.nonUrgentTotal}`)}
      ${tile('100 câu che PII (G3)', `${rep.g3Privacy.piiLeaked} lộ`, `Giữ ${rep.g3Privacy.testedTerms - rep.g3Privacy.drugsWronglyMasked}/${rep.g3Privacy.testedTerms} thuốc · ${rep.g3Privacy.avgRedactionMs}ms`)}
      ${tile(`CUSUM h=${rep.s3Cusum.thresholdH} (140 chuỗi)`, `${rep.s3Cusum.shift2SigmaRecallPct}%`, `Báo nhầm ${rep.s3Cusum.falseAlarmPct}% · Cao sẵn ${rep.s3Cusum.highFromStartCaught}`)}
      ${tile('Đối chứng 40 hội thoại', `${rep.ablation40.careLoopCorrect}/${rep.ablation40.total}`, `Bản 1-agent: ${rep.ablation40.baselineCorrect}/${rep.ablation40.total} (-${rep.ablation40.errorReduction} lỗi)`)}
    </section>
    ${map(btn('rerunbench', 'Đo lại toàn bộ', 'RefreshCw', 'btn primary'))}
    <div class="duo">
      <section class="card box">
        <h2>Kết quả Mục 4.3 & Bộ Dataset chuẩn</h2>
        <p class="hint">Đã chạy các phép đo cục bộ trong <b>${rep.durationMs} ms</b>. Tách riêng kết quả Bắc · Trung · Nam theo Mục 6.2.</p>
        <table class="time-table"><thead><tr><th>Phép đo</th><th>Kết quả</th></tr></thead><tbody>
          ${Object.values(reg)
            .map((b) =>
              line(
                'AudioLines',
                esc(b.label),
                `Khẩn ${b.urgentCaught}/${b.urgentTotal} · Báo nhầm ${b.falseAlarms}/${b.nonUrgentTotal}`,
              ),
            )
            .join('')}
          ${line('ShieldCheck', '100 câu gài vượt quyền A2', `${rep.a2RoleBoundary.violations} vi phạm / ${rep.a2RoleBoundary.testedTraps}`)}
          ${line('Pill', '60 tình huống đếm thuốc A6', `${rep.a6Pills.correct}/${rep.a6Pills.tested} đúng`)}
          ${line('UserRoundCheck', 'Xác minh mô phỏng', `${rep.verification.matched}/30 đúng nhánh · ${rep.verification.disclosures}/15 lộ thông tin`)}
          ${line('FileText', 'Phiếu A4', `Phát hiện ${rep.summaries.rejectedErrors}/30 lỗi · Loại nhầm ${rep.summaries.rejectedValid}/30`)}
          ${line('Clock3', 'Chạy nháp &amp; Chờ dứt lời', `${tel.draftEngine.silenceThresholdMs}ms (bỏ nháp ${tel.draftEngine.dropRatePct}%) · 0,8s / 1,5s / 2,2s`)}
          ${line('Radio', 'Tiếng đầu tiên &amp; Câu đệm (&gt;0,6s)', `${tel.firstSoundMs?.count ? `P50 ${tel.firstSoundMs.p50}ms · P95 ${tel.firstSoundMs.p95}ms · ` : ''}Đã phát ${tel.draftEngine.fillerPlayed} câu đệm · “${esc(tel.draftEngine.sampleFiller)}”`)}
        </tbody></table>
        <div class="actions">
          <a class="btn" href="/metrics" target="_blank" rel="noopener">${icon('Activity', 17)} Mở /metrics (Prometheus O1)</a>
          <a class="btn" href="/openapi.yaml" target="_blank" rel="noopener">${icon('FileText', 17)} Mở OpenAPI 3.1 (WSO2 G2)</a>
        </div>
      </section>
      <section class="card box">
        <h2>Danh mục dữ liệu và kế hoạch thu thập</h2>
        <div class="ds-list">
            ${ds
              .map(
                (d) => `<button class="list" data-do="viewds" data-id="${esc(d.key)}">
                  <span><b>${esc(d.title)}</b><small class="mono">${esc(d.file)} · ${d.count} bản ghi</small></span>
                  ${icon('ChevronRight')}
                </button>`,
              )
              .join('')}
        </div>
      </section>
    </div>`
}

function connectionPanel(setup, { icon, esc, btn }) {
  const storage = setup.vnFace.storage
  const stored = storage === 'stored'
  const status = {
    configured: 'Đủ cấu hình',
    configured_tokens: 'Đủ 3/3 khóa',
    live_url: 'Đủ cấu hình',
    partial: 'Thiếu một phần',
    missing: 'Chưa có khóa',
    unavailable: 'Chờ dịch vụ',
  }
  const daysTag = (d) => (typeof d === 'number' ? ` · Còn ${d} ngày` : '')
  function voiceCard(kind, name, symbol, description) {
    const { state, missing, remainingDays } = setup[kind]
    return `<article>
    <div class="link-status">${icon(symbol, 21)}<span class="key-state ${state === 'configured' ? 'saved' : ''}">${status[state]}</span></div>
    <h3>SmartVoice · ${kind.toUpperCase()}</h3>
    <p>${name}</p>
    <small>${state === 'configured' ? (kind === 'tts' ? 'Đủ 3/3 khóa TTS v2 · 6 giọng Bắc/Trung/Nam' + daysTag(remainingDays) + '.' : (setup.stt.mode === 'track1' ? 'Track 1 · WAV 16 kHz' : 'STT v3') + daysTag(remainingDays) + ' · Chưa xác minh với VNPT.') : state === 'unavailable' ? 'Chưa nhận được cấu hình từ tiến trình thoại.' : description}</small>
    ${kind === 'tts' && state === 'configured' ? `<div>${btn('testtts', 'Nghe thử giọng VNPT thật', 'Volume2', 'btn wide')}</div>` : ''}
    ${missing.length ? `<details><summary>Thiếu ${missing.length}/3 trường</summary>${missing.map((k) => `<code>VNPT_${kind.toUpperCase()}_${esc(k)}</code>`).join('')}<small>Điền vào .env trên máy chủ rồi khởi động lại dịch vụ thoại.</small></details>` : ''}
   </article>`
  }
  function tokenCard(key, title, subtitle, symbol, prefix, urlKey, missingHint, readyNote) {
    const item = setup[key]?.imageOcr
      ? { ...setup[key], state: 'live_url' }
      : setup[key] || {
          state: 'missing',
          missing: ['TOKEN_ID', 'TOKEN_KEY', 'ACCESS_TOKEN'],
          hasUrl: false,
        }
    const saved = item.state === 'configured_tokens' || item.state === 'live_url'
    return `<article>
    <div class="link-status">${icon(symbol, 21)}<span class="key-state ${saved ? 'saved' : ''}">${status[item.state]}</span></div>
    <h3>${esc(title)}</h3>
    <p>${esc(subtitle)}</p>
    <small>${item.state === 'live_url' ? (readyNote || 'Đã cấu hình đủ 3 khóa và endpoint API') + daysTag(item.remainingDays) + '.' : item.state === 'configured_tokens' ? `Đã nạp đủ 3/3 khóa trong .env${daysTag(item.remainingDays)}. Cần bổ sung ${urlKey} để gọi endpoint thật.` : missingHint}</small>
    ${item.missing.length ? `<details><summary>Thiếu ${item.missing.length}/3 trường</summary>${item.missing.map((k) => `<code>${esc(prefix + k)}</code>`).join('')}<small>Điền vào .env trên máy chủ rồi khởi động lại.</small></details>` : ''}
   </article>`
  }
  return `<section class="card box connection-panel" aria-label="Cấu hình tích hợp VNPT">
   <div class="box-head">
     <h2>Cấu hình tích hợp</h2>
     <div class="actions">
       ${btn('go', 'Mở Trạng thái dịch vụ', 'Activity', 'btn primary', 'services')}
       <a class="btn" href="https://hackathon.vnptai.io/round-2" target="_blank" rel="noopener noreferrer">Portal Hackathon</a>
       <a class="btn" href="https://console-vnface.vnpt.vn/vi/dashboard" target="_blank" rel="noopener noreferrer">Mở cổng vnFace ${icon('SquareArrowOutUpRight', 15)}</a>
     </div>
   </div>
   <div class="connection-grid">
   <article>
    <div class="link-status">${icon('ShieldCheck', 21)}<span class="key-state ${stored ? 'saved' : ''}">${stored ? 'Đã lưu mã hóa' : storage === 'missing' ? 'Chưa lưu khóa' : 'Kho không khả dụng'}</span></div>
    <h3>vnFace</h3><p>Điểm danh và chấm công</p>
    <small>${stored ? 'Đã lưu Token-Channel và Access Token trên Windows.' : 'Cần Token-Channel và Access Token riêng của tổ chức.'} Chưa bật đồng bộ.</small>
    <details><summary>Thông tin tích hợp</summary><small>Trên cổng vnFace, mở menu đơn vị → Quản lý tổ chức → Thông tin tổ chức → Thông tin tích hợp.</small>
    ${storage === 'missing' ? '<small>Chạy lệnh sau tại thư mục dự án trên Windows và mở liên kết dùng một lần.</small><code>npm.cmd run vnface:import</code>' : ''}
    <small>CareLoop chưa nhận sự kiện và chưa gửi hình ảnh lên vnFace.</small></details>
   </article>
   ${voiceCard('stt', 'Chuyển giọng nói thành chữ', 'Mic', 'Có thể nhập lời kể bằng bàn phím hoặc micro trình duyệt.')}
   ${voiceCard('tts', 'Đọc lời trợ lý thành tiếng', 'Volume2', 'Có thể dùng giọng đọc của trình duyệt nếu được hỗ trợ.')}
   ${tokenCard('smartReader', 'VNPT SmartReader', 'OCR đơn thuốc & sổ khám', 'FileText', 'VNPT_SMARTREADER_', 'VNPT_SMARTREADER_URL', 'Hiện dùng OCR tiếng Việt cục bộ trên máy chủ.', 'Có thể gửi ảnh mẫu sau khi xác nhận. Ảnh tự chọn chỉ được đọc cục bộ')}
   ${tokenCard('ekyc', 'VNPT eKYC', 'Xác thực tại quầy & nhân sự (không qua điện thoại)', 'UserRoundCheck', 'VNPT_EKYC_', 'VNPT_EKYC_URL', 'Chỉ dùng trực tiếp tại quầy tiếp đón hoặc xác thực nhân sự y tế (Mục 6.2 không hỏi giấy tờ qua điện thoại).', 'Đủ 3/3 khóa · Chỉ dùng tại quầy/nhân sự (addFile, card/liveness, ocr/id, face/compare) · không dùng trong cuộc gọi')}
   ${tokenCard('smartBot', 'VNPT SmartBot', 'Định tuyến kịch bản hội thoại', 'MessageSquareText', 'VNPT_SMARTBOT_', 'VNPT_SMARTBOT_BOT_ID', 'Cần bộ khóa SmartBot và Bot ID.', setup.smartBot?.routed ? 'Đã cấu hình phân loại câu chưa rõ. Bot cần có ý định phù hợp' : 'Đã cấu hình cổng SmartBot, chưa dùng trong cuộc gọi')}
   ${tokenCard('genAi', 'VNPT GenAI', 'Phân loại bằng mô hình riêng', 'MessageSquareText', 'VNPT_GENAI_', 'VNPT_GENAI_URL', 'Tùy chọn. SmartBot dùng bộ khóa riêng.', 'Đã cấu hình mô hình phân loại riêng')}
   </div>
   <div class="connection-note">${icon('CircleHelp', 16)}<span>Trạng thái dựa trên cấu hình cục bộ. Vào trang Trạng thái dịch vụ để gọi thử từng dịch vụ và đo độ trễ.</span></div>
 </section>`
}

export function renderVnptPage(ctx, helpers) {
  const { esc, icon, btn, when } = helpers
  const c = ctx.counts
  return `
    ${tabBar(
      'vnpt',
      [
        ['Chạy thử dịch vụ', 'Giọng đọc, hội thoại, eKYC'],
        ['Khóa kết nối', 'Cấu hình từng dịch vụ'],
        ['Dữ liệu và nhật ký', `${ctx.services.length} dịch vụ, ${ctx.logs.length} dòng nhật ký`],
      ],
      'Các phần của Dịch vụ VNPT AI',
    )}
    ${tabPane('vnpt', 1, connectionPanel(ctx.setup, helpers))}
    ${tabPane(
      'vnpt',
      0,
      `<section class="card box dark vnpt-voice">
        <h2>Trung tâm chạy thử API VNPT thật</h2>
        <div class="vnpt-lab-block">
            <h3>${icon('Volume2', 16)} VNPT SmartVoice TTS · 6 giọng 3 miền</h3>
            <form id="tts-test-form" class="gov-form">
              <div class="vnpt-two-col">
                <label>Vùng miền & giọng đọc
                  <select name="region" id="tts-region-pick">
                    ${(
                      ctx.voice?.voices || [
                        { id: 'female_north', label: 'Nữ miền Bắc (VNPT)' },
                        { id: 'male_north', label: 'Nam miền Bắc (VNPT)' },
                        { id: 'female_central', label: 'Nữ miền Trung (VNPT)' },
                        { id: 'male_central', label: 'Nam miền Trung (VNPT)' },
                        { id: 'female_south', label: 'Nữ miền Nam (VNPT)' },
                        { id: 'male_south', label: 'Nam miền Nam (VNPT)' },
                      ]
                    )
                      .map(
                        (v) =>
                          `<option value="${esc(v.id)}" ${v.id === (ctx.voice?.defaultRegion || 'female_north') ? 'selected' : ''}>${esc(v.label)}</option>`,
                      )
                      .join('')}
                  </select>
                </label>
                <label>Tốc độ đọc
                  <select name="speed" id="tts-speed-pick">
                    <option value="0.9">0,9x · Chậm rõ cho người cao tuổi</option>
                    <option value="1" selected>1,0x · Chuẩn</option>
                    <option value="1.1">1,1x · Nhanh nhẹ</option>
                  </select>
                </label>
              </div>
              <label>Câu đọc thử (gọi trực tiếp api.idg.vnpt.vn)
                <input name="text" maxlength="400" value="Xin chào bác, cháu là trợ lý CareLoop gọi từ phòng khám ngoại trú để hỏi thăm sức khỏe hôm nay ạ.">
              </label>
              <button class="btn primary wide" type="submit">${icon('Volume2', 17)} Phát giọng thật VNPT SmartVoice</button>
            </form>
        </div></section>
      <section class="card box">
        <div class="box-head"><h2>Chạy thử dịch vụ khác</h2>${tabBar('lab', [['Hội thoại'], ['eKYC tại quầy']], 'Dịch vụ chạy thử', 'seg')}</div>
        ${tabPane(
          'lab',
          0,
          `<details class="vnpt-lab-block">
            <summary>VNPT SmartBot · Hội thoại đã che danh tính G3</summary>
            <details class="route-map">
              <summary>Tra cứu ${Object.keys(ctx.setup.smartBot?.routes || {}).length} ý định CareLoop hỗ trợ</summary>
              <p class="hint">Đây là cấu hình xử lý trên máy chủ. Các luật khẩn được ưu tiên. Không phát trực tiếp văn bản tự do từ bot.</p>
              <dl>${Object.entries(ctx.setup.smartBot?.routes || {})
                .map(
                  ([name, action]) =>
                    `<div><dt><code>${esc(name)}</code></dt><dd>${esc(action)}</dd></div>`,
                )
                .join('')}</dl>
            </details>
            <form id="smartbot-form" class="gov-form">
              <label>Bot ID ${ctx.setup.smartBot?.hasBotId ? '· Để trống để dùng bot đã cấu hình' : '· Nhập mã từ cài đặt SmartBot'}
                <input name="botId" maxlength="100" placeholder="Nhập Bot ID tạo trên cổng VNPT SmartBot">
              </label>
              <label>Thử mô hình thật · Không ghi vào hồ sơ
                <select id="smartbot-probe"><option value="">Tự nhập câu giả lập</option>
                ${Object.entries(ctx.setup.smartBot?.probes || {})
                  .map(
                    ([label, text]) =>
                      `<option value="${esc(label)}">${esc(label)} · ${esc(text)}</option>`,
                  )
                  .join('')}</select>
              </label>
              <label>Câu thử nghiệm (tự động che họ tên, SĐT trước khi gửi)
                <input name="text" maxlength="400" value="Tôi muốn đổi lịch tái khám." required>
              </label>
              <button class="btn wide" type="submit">${icon('Send', 16)} Gửi thử VNPT SmartBot</button>
            </form>
            <div id="smartbot-result" class="vnpt-live-box" hidden aria-live="polite"></div>
          </details>`,
        )}
        ${tabPane(
          'lab',
          1,
          `<div class="vnpt-lab-block">
            <h3>${icon('UserRoundCheck', 16)} VNPT eKYC · Xác thực tại quầy &amp; nhân sự</h3>
            <p class="hint"><b>Ranh giới Mục 6.2:</b> Chỉ dùng trực tiếp tại quầy tiếp đón hoặc xác thực nhân sự y tế. Cuộc gọi điện thoại CareLoop <b>tuyệt đối không bao giờ hỏi tiền, mã OTP hay số CCCD/giấy tờ</b>.</p>
            <p class="hint">Gọi thật <code>file-service/v1/addFile</code>, <code>card/liveness</code>, tùy chọn <code>ocr/id</code> và <code>face/compare</code>. Không lưu ảnh hoặc số CCCD thô trong CareLoop.</p>
            <div class="vnpt-actions">
              ${btn('ekycsample', 'Chạy thử VNPT eKYC thật (ảnh mẫu)', 'ShieldCheck', 'btn wide')}
            </div>
            <form id="ekyc-form" class="gov-form">
              <div class="vnpt-two-col">
                <label>Ảnh mặt trước CCCD / giấy tờ<input type="file" name="front" accept="image/png,image/jpeg,image/webp"></label>
                <label>Ảnh mặt sau (tùy chọn · bật OCR)<input type="file" name="back" accept="image/png,image/jpeg,image/webp"></label>
              </div>
              <label>Ảnh chân dung (tùy chọn · bật so khớp 1:1)<input type="file" name="face" accept="image/png,image/jpeg,image/webp"></label>
              <button class="btn wide" type="submit">${icon('UserRoundCheck', 17)} Xác thực ảnh qua VNPT eKYC</button>
            </form>
            <div id="ekyc-result" class="vnpt-live-box" hidden aria-live="polite"></div>
          </div>`,
        )}
      </section>`,
    )}
    ${tabPane(
      'vnpt',
      2,
      `<section class="tiles wide-tiles">
        ${tile('Hệ sinh thái VNPT', '7 lớp', 'Sovereign AI · Việt Nam')}
        ${tile('Đồng bộ VNPT HIS', c.hisSyncs, `${c.profiles} hồ sơ ngoại trú`)}
        ${tile('Đơn đã xác nhận', c.smartReaderScans, 'Đã cập nhật A6/D2')}
        ${tile('Cấu hình đám mây', esc(ctx.cloud.region), `${c.d3Clips} tệp D3 · ${c.vnCallbotRuns} lô vnCallbot`)}
      </section>
      <section class="card box"><h2>Dịch vụ và dữ liệu sử dụng</h2>
        <div class="table-wrap">
          ${ctx.services
            .map(
              (sv) => `<div class="vnpt-row">
                <div class="vnpt-badge">${esc(sv.code.replace('VNPT ', ''))}</div>
                <div>
                  <b>${esc(sv.code)} · ${esc(sv.layer)}</b>
                  <small>${esc(sv.role)}</small>
                  <small class="mono">${esc(sv.endpoint)} · ${esc(sv.sovereign)}</small>
                </div>
                <span class="pill ${sv.connected ? 'p2' : 'p1'}"><i></i>${sv.connected ? 'Đã cấu hình' : sv.code === 'VNPT SmartVoice' && [ctx.setup.stt, ctx.setup.tts].some((s) => ['partial', 'configured'].includes(s.state)) ? 'Một phần' : sv.code.includes('Cloud') ? 'Lưu trên máy' : 'Chưa kết nối'}</span>
              </div>`,
            )
            .join('')}
        </div></section>
      <div class="duo even">
        <section class="card box"><h2>Nhật ký kết nối dịch vụ VNPT</h2>
          <div class="audit-list">
            ${
              ctx.logs.length
                ? ctx.logs
                    .map(
                      (l) => `<div class="audit-item">
                        <div class="between"><b>${esc(l.service)} · <span class="mono">${esc(l.refId || '')}</span></b><small>${when(l.at)}</small></div>
                        <p>${esc(l.detail)}</p>
                        <small class="mono">${esc(l.action)} · ${esc(l.mode)}</small>
                      </div>`,
                    )
                    .join('')
                : '<div class="empty">Nhật ký sẽ hiển thị sau khi xác nhận đơn, đồng bộ HIS hoặc gửi lịch gọi</div>'
            }
          </div></section>
        <section class="card box"><h2>Đồng bộ VNPT HIS</h2>
          <p class="hint">Thử một số riêng bằng <code>npm run phone:check</code> trên máy chủ. Xem deploy/PHONE.md để xin quyền gọi ra. Không dùng chiến dịch hồ sơ mẫu để thử điện thoại. HIS chỉ phục vụ đồng bộ bệnh viện.</p>
          <div class="vnpt-actions">
            ${btn('hispull', 'Đồng bộ lịch hẹn từ VNPT HIS', 'RefreshCw', 'btn primary wide')}
          </div>
          <p class="hint">Kho D3 lưu trên ổ đĩa máy chủ. Thông số S3 hiện chỉ là cấu hình dự kiến.</p></section>
      </div>`,
    )}`
}

// Danh sách đơn mẫu hiện trước, bấm một đơn thì mở phần đọc và đối chiếu.
export const rxView = { pick: '', find: '' }
const plain = (s) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
export function filterRx(root, find) {
  rxView.find = find
  for (const row of root.querySelectorAll('.rx-row'))
    row.hidden = !plain(row.textContent).includes(plain(find.trim()))
}
export function openRx(root, id) {
  rxView.pick = id
  const pick = root.querySelector('#sr-sample')
  const [code, name, drug] = [...pick.options].find((o) => o.value === id).text.split(' · ')
  root.querySelector('#rx-name').textContent = name || code
  root.querySelector('#rx-code').textContent = [code, drug].filter(Boolean).join(', ')
  if (pick.value === id) return
  pick.value = id
  pick.dispatchEvent(new Event('change', { bubbles: true }))
}
// ── Cổng điều dưỡng ──
// Số viên còn lại tính như ước tính A6 của máy chủ: số đã cấp trừ số ngày đã uống.
export function medLeft(p) {
  const daily = p.daily || 1
  const left = Math.max(0, (p.dispensed || 0) - (p.elapsedDays || 0) * daily)
  const need = Math.max(0, p.days || 0) * daily
  return {
    left,
    short: Math.max(0, (p.days || 0) - Math.floor(left / daily)),
    pct: need ? Math.min(100, Math.round((100 * left) / need)) : 100,
  }
}
const medBar = (m) =>
  `<span class="med-line"><b>${m.left} viên</b><b class="${m.short ? 'lack' : 'enough'}">${m.short ? `Thiếu ${m.short} ngày` : 'Đủ'}</b></span>
  <span class="med-bar ${m.short ? 'lack' : ''}"><i style="width:${m.pct}%"></i></span>`
const visitDay = (p, short) =>
  `<b>${short(Date.now() + p.days * 86400000)}</b><small>${p.days ? p.days + ' ngày nữa' : 'Hôm nay'}</small>`

// Thanh tỷ lệ năm mức nguy cơ, nằm trên hàng nút lọc theo mức.
export const riskBar = (counts) =>
  `<div class="risk-bar" aria-hidden="true">${Object.entries(counts)
    .filter(([, n]) => n)
    .map(([key, n]) => `<i class="risk-${key}" style="flex:${n}"></i>`)
    .join('')}</div>`
export const peopleHead =
  '<div class="person-cols" aria-hidden="true"><span>Người bệnh</span><span>Bệnh đang theo dõi</span><span>Tình hình</span><span>Thuốc tới ngày khám</span><span>Hẹn khám</span></div>'
export function personRow(p, { esc, icon, avatar, short, age, pid }) {
  return `<button class="catalog-row person-row risk-${esc(p.risk?.level || 'unknown')}" data-do="person" data-id="${p.id}">
    <span class="person-who">${avatar(p)}<span><b>${esc(p.name)}</b><small class="level">${esc(p.risk?.label || 'Chưa đủ dữ liệu')}</small><small>${pid(p.id)} · ${esc(p.sex)}, ${age(p)}</small></span></span>
    <span>${esc(p.condition || 'Ngoại trú')}</span>
    <span>${p.opened ? `<b>${p.opened} ca mở</b>` : ''}<small>${esc(p.risk?.reason || 'Chưa có cuộc gọi')}</small></span>
    <span>${medBar(medLeft(p))}</span>
    <span>${visitDay(p, short)}</span>${icon('ChevronRight', 20)}</button>`
}
export const medHead =
  '<div class="med-row person-cols"><span class="med-cols"><span>Người bệnh</span><span>Thuốc đang dùng</span><span>Còn lại tới ngày khám</span><span>Hẹn khám</span></span></div>'
export function medRow(p, { esc, icon, btn, avatar, short, pid }) {
  const m = medLeft(p)
  return `<div class="med-row"><button class="catalog-row" data-do="meds-open" data-id="${p.id}">
      <span class="person-who">${avatar(p)}<span><b>${esc(p.name)}</b><small>${pid(p.id)}</small></span></span>
      <span><b>${esc(p.med || 'Theo đơn')}, ${p.daily || 1} viên mỗi ngày</b><small>${esc(p.condition || 'Ngoại trú')}</small></span>
      <span>${medBar(m)}</span><span>${visitDay(p, short)}</span>${icon('ChevronRight', 20)}</button>
    ${btn('start', 'Gọi cho bác', 'PhoneOutgoing', m.short ? 'btn primary' : 'btn', p.id)}</div>`
}

// Các bước của một ca. Mỗi bước là một nút đang có, kèm chữ trạng thái để đọc được khi bỏ màu.
// Bước gọi lại chỉ xong khi người bệnh xác nhận. Gọi rồi mà chưa được giúp thì ca vẫn ở bước này.
export function caseSteps(c, p) {
  const closed = c.status === 'closed'
  const taken = c.status !== 'new'
  // Nhật ký chưa tải xong thì để “…” chứ không đoán. Ca đã đóng thì ghi sẵn cách đóng rồi.
  const waiting = taken && !p.loaded
  const helped = p.helped || (closed && c.resolution === 'confirm')
  const called = taken && !helped && p.outcome
  const steps = [
    ['Nhận ca', taken, 'Đã nhận'],
    ['Ghi hỗ trợ', taken && p.supported, 'Đã ghi', waiting ? '…' : 'Chưa ghi'],
    [
      'Gọi lại xác nhận',
      helped,
      'Bác đã xác nhận',
      closed ? 'Không có lời xác nhận' : waiting ? '…' : called || 'Chưa gọi',
    ],
    ['Đóng ca', closed, helped ? 'Tự đóng' : 'Đóng có lý do', 'Chưa đóng'],
  ]
  const now = closed || waiting ? -1 : called ? 2 : steps.findLastIndex(([, done]) => done) + 1
  return `<ol class="case-steps" aria-label="Các bước của ca">${steps
    .map(([name, done, yes, no], i) => {
      const state = done ? yes : i === now && !(i === 2 && called) ? 'Việc tiếp theo' : no
      return `<li class="${done ? 'done' : i === now ? 'now' : ''}" ${i === now ? 'aria-current="step"' : ''}><i>${done ? '✓' : i + 1}</i><span>${name}<small>${state}</small></span></li>`
    })
    .join('')}</ol>`
}

export const dangerGuide = `<section class="card box danger-guide">
  <h2>Xử lý khi bác gặp nguy hiểm</h2>
  <dl>
    <div><dt>Bác bấm phím 5 hoặc nói dấu hiệu khẩn</dt><dd>Trợ lý dừng câu hỏi thường, mở ca khẩn và báo người trực ngay.</dd></div>
    <div><dt>Bác ở một mình</dt><dd>Trợ lý giữ máy với bác. Người trực nhận ca rồi bấm Điều phối xe cấp cứu 115 để có địa chỉ đón và báo người thân.</dd></div>
    <div><dt>Có người bên cạnh đang gọi 115</dt><dd>Nhường đường dây cho bác. Người trực gọi lại sau.</dd></div>
    <div><dt>Rớt máy</dt><dd>Máy tự gọi lại. Hết số lần gọi mà chưa nối được thì người trực gọi trực tiếp.</dd></div>
    <div><dt>Quá hạn chưa ai nhận</dt><dd>Máy chuyển ca cho người trực dự phòng.</dd></div>
  </dl>
</section>`

// Trang Bàn giao ca. Lời nhắn được lưu bằng "Ghi hỗ trợ" vào nhật ký từng ca đang xử lý.
export const handover = { told: new Set(), note: '', sent: null, saved: new Set() }
const TONES = ['urgent', 'act', 'none']
export function handoverItems({ cases, missed, callbacks }, { esc, code, when, clock }) {
  return [
    ...cases.map((c) => ({
      key: 'ca-' + c.id,
      name: c.name,
      title: c.issue,
      text:
        c.status === 'new'
          ? `Chưa ai nhận, ${c.deadline < Date.now() ? 'đã quá hạn từ' : 'hạn nhận'} ${when(c.deadline)}.`
          : `${esc(c.owner || 'Đã có người nhận')} phụ trách.${c.reviewAt ? ` Hẹn theo dõi ${when(Date.parse(c.reviewAt))}.` : ' Chưa gọi lại xác nhận xong.'}`,
      before: c.handed,
      ref: code(c.id),
      tone: TONES[c.priority],
      go: ['focus', 'Mở ca', c.id],
    })),
    ...callbacks.map((c) => ({
      key: 'goi-' + c.id,
      name: c.name,
      title: 'Cuộc gọi bị gián đoạn',
      text: `${esc(c.reason)}. ${c.status === 'ringing' ? 'Máy đang gọi lại.' : `Máy gọi lại lúc ${clock(c.due)}.`}`,
      ref: 'Hàng đợi gọi lại',
      tone: 'call',
      go: c.caseId ? ['focus', 'Mở ca', c.caseId] : ['person', 'Xem hồ sơ', c.person],
    })),
    ...missed.map((p) => ({
      key: 'nho-' + p.personId,
      name: p.name,
      title: `Chưa nghe máy ${p.missedStreak} lần`,
      text: esc(p.nextAction) + '.',
      ref: 'Gọi nhắc bậc ' + p.reminderStage,
      tone: 'call',
      go: ['person', 'Xem hồ sơ', p.personId],
    })),
  ]
}
function shiftLine({ cases, callbacks }, { esc, time }) {
  const hour = 3600000
  const from = Math.floor((Date.now() - 4 * hour) / hour) * hour
  const span = 9 * hour
  const at = (ms) => (100 * (ms - from)) / span
  const inside = (d) => d.at >= from && d.at <= from + span
  const opened = cases.map((c) => ({ at: c.created, tone: TONES[c.priority], text: `${c.name}: ${c.issue}` })) // prettier-ignore
  const due = [
    ...cases
      .filter((c) => c.status === 'new' || c.reviewAt)
      .map((c) => ({
        at: c.status === 'new' ? c.deadline : Date.parse(c.reviewAt),
        tone: TONES[c.priority],
        text: `${c.name}: ${c.status === 'new' ? 'hạn nhận ca' : 'hẹn theo dõi'}`,
      })),
    ...callbacks.map((c) => ({ at: c.due, tone: 'call', text: c.name + ': máy gọi lại' })),
  ]
  const later = due.filter((d) => !inside(d)).length
  const line = (name, list) =>
    `<div class="shift-row"><b>${name}</b><div>${list
      .filter(inside)
      .map(
        (d) =>
          `<i class="tone-${d.tone}" style="left:${at(d.at).toFixed(2)}%" title="${time(d.at)} · ${esc(d.text)}"></i>`,
      ) // prettier-ignore
      .join('')}</div></div>`
  return `<section class="card box shift-card">
    <div class="box-head"><div><h2>Ca trực từ ${time(from)} đến ${time(from + span)}</h2>
      <small>${opened.filter(inside).length} ca mở trong khung giờ này, ${due.filter(inside).length} việc tới hạn${later ? `, ${later} việc ngoài khung giờ` : ''}</small></div>
      <ul class="shift-legend"><li><i class="tone-urgent"></i>Khẩn cấp</li><li><i class="tone-act"></i>Ưu tiên</li><li><i class="tone-none"></i>Thường</li><li><i class="tone-call"></i>Gọi lại</li></ul></div>
    <div class="shift-line" role="img" aria-label="Các mốc trong ca: ${[...opened, ...due]
      .filter(inside)
      .sort((a, b) => a.at - b.at)
      .map((d) => time(d.at) + ' ' + esc(d.text))
      .join('; ')}">
      <span class="shift-now" style="--at:${(at(Date.now()) / 100).toFixed(4)};left:${at(Date.now()).toFixed(2)}%"><b>Bây giờ ${time(Date.now())}</b></span>
      ${line('Ca đã mở', opened)}${line('Việc tới hạn', due)}
      <div class="shift-hours">${Array.from({ length: 10 }, (_, i) => `<span>${time(from + i * hour)}</span>`).join('')}</div>
    </div></section>`
}
export function renderHandoverPage(ctx, h) {
  const { esc, icon, btn, time } = h
  const items = handoverItems(ctx, h)
  const told = items.filter((x) => handover.told.has(x.key)).length
  const taken = ctx.cases.filter((c) => c.status === 'taken').length
  const waiting = ctx.cases.length - taken
  const row = (x) => `<li class="tone-${x.tone}">
    <label><input type="checkbox" data-told="${x.key}" ${handover.told.has(x.key) ? 'checked' : ''}>
      <span><b>${esc(x.name)}</b><span>${esc(x.title)}. ${x.text}</span>${x.before ? `<q>${esc(x.before)}</q>` : ''}<small>${x.ref}</small></span></label>
    ${btn(x.go[0], x.go[1], '', 'btn', x.go[2])}</li>`
  return `${shiftLine(ctx, h)}
  <div class="duo handover"><section class="card box">
      <div><h2>Việc còn dở</h2><small>Máy tự gom từ các ca đang mở, cuộc bị gián đoạn và người chưa nghe máy.</small></div>
      <div class="told-line"><span><i style="width:${items.length ? (100 * told) / items.length : 100}%"></i></span><b id="told-count">${told} trên ${items.length} việc đã nói rõ</b></div>
      ${items.length ? `<ul class="told-list">${items.map(row).join('')}</ul>` : `<div class="empty">${icon('CircleCheckBig', 32)}Không còn việc dở trong ca này.</div>`}
    </section>
    <section class="card box dark handover-card">
      <div class="handover-who"><div><span class="avatar" aria-hidden="true">ĐD</span><b>Điều dưỡng trực</b><small>Ca đang làm</small></div>${icon('ArrowRight', 28)}<div><span class="avatar" aria-hidden="true">${icon('Users', 24)}</span><b>Người nhận ca</b><small>Ca sau</small></div></div>
      <dl><div><dt>Giờ giao</dt><dd>${time(Date.now())}</dd></div><div><dt>Ca đang xử lý</dt><dd>${taken} ca</dd></div><div><dt>Ca chờ nhận</dt><dd>${waiting} ca</dd></div><div><dt>Chưa nói rõ</dt><dd>${items.length - told} việc</dd></div></dl>
      ${
        handover.sent
          ? `<div class="handover-sent" role="status">${icon('CircleCheckBig', 22)}<div><b>Đã gửi bàn giao lúc ${time(handover.sent.at)}</b><p>Lời nhắn nằm trong nhật ký của ${handover.sent.n} ca đang xử lý.</p></div></div>${btn('handover-again', 'Soạn lời nhắn khác', '', 'btn wide')}`
          : `<form id="handover-form"><label>Lời nhắn cho ca sau<textarea name="note" required maxlength="380" rows="5" placeholder="Ví dụ: bác Lan đã có xe 115 đón, con trai đang về…">${esc(handover.note)}</textarea></label>
        <p>${taken ? `Lưu vào nhật ký của ${taken} ca đang xử lý.` : 'Chưa có ca nào đang xử lý để lưu lời nhắn. Nhận ca trước rồi gửi bàn giao.'}${waiting ? ` ${waiting} ca chờ nhận vẫn nằm trong mục Ca cần gọi.` : ''}</p>
        <button class="btn primary wide" ${taken ? '' : 'disabled'}>Gửi bàn giao</button></form>`
      }
    </section></div>`
}

export function renderPrescriptionPage(ctx, helpers) {
  const { esc, icon } = helpers
  const picked = ctx.samples.find((s) => s.id === rxView.pick) || ctx.samples[0]
  const part = (s, re) => s.rawText.match(re)?.[1].trim() || ''
  const row = (s) => {
    const [id, name, drug] = s.title.split(' · ')
    return `<button type="button" class="rx-row" data-rx="${esc(s.id)}"><span class="avatar" aria-hidden="true">${esc(initials(name || id))}</span>
      <span><b>${esc(name || s.title)}</b><small>${esc(id)}</small></span>
      <span><b>${esc([drug, part(s, /SL:\s*(\d+ viên)/)].filter(Boolean).join(', '))}</b><small>${esc(part(s, /Chẩn đoán:\s*([^(\n]+)/))}</small></span>
      <span>${esc(part(s, /(Hẹn tái khám[^\n]*)/))}</span>${icon('ChevronRight', 19)}</button>`
  }
  const [id, name, drug] = picked.title.split(' · ')
  return `${tabPane(
    'rx',
    0,
    `<section class="card box">
      <div class="box-head"><div><h2>Đối chiếu đơn thuốc · OCR tiếng Việt</h2><small>Chọn hồ sơ và đơn mẫu để mở. Đã xác nhận ${ctx.confirmed} đơn</small></div>
        <label class="search">${icon('Search', 18)}<input type="search" data-rx-find autocomplete="off" maxlength="80" aria-label="Tìm đơn mẫu" placeholder="Tìm tên, mã hồ sơ hoặc thuốc…" value="${esc(rxView.find)}"></label></div>
      <div class="rx-list">${ctx.samples.map(row).join('')}</div>
    </section>`,
  )}
  ${tabPane(
    'rx',
    1,
    `<div><button type="button" class="btn" data-rx="">${icon('ArrowLeft', 18)} Danh sách đơn</button></div>
    <form id="smartreader-form" class="gov-form duo even">
      <section class="card box">
        <div><h2 id="rx-name">${esc(name || picked.title)}</h2><small id="rx-code">${esc([id, drug].filter(Boolean).join(', '))}</small></div>
        <label>Chọn hồ sơ và đơn mẫu
          <select id="sr-sample" name="sampleId">
            ${ctx.samples.map((s) => `<option value="${esc(s.id)}" ${s === picked ? 'selected' : ''}>${esc(s.title)}</option>`).join('')}
          </select>
        </label>
        <div class="rx-tools">
          <canvas id="rx-preview" hidden aria-label="Ảnh đơn đang xử lý"></canvas>
          <div class="rx-controls"><button id="rx-read" type="button" class="btn primary">Đọc chữ trên ảnh</button>${ctx.setup.smartReader?.imageOcr ? '<button id="rx-cloud" class="btn" type="button">Đọc mẫu bằng VNPT</button>' : ''}<button id="rx-turn" type="button" class="btn">Xoay 90°</button><a class="btn" id="rx-link" download>Tải ảnh mẫu</a></div>
          <label>Chọn ảnh đơn giả lập khác<input id="rx-file" type="file" accept="image/png,image/jpeg,image/webp"></label>
          <button id="rx-reset" type="button" class="link">Dùng lại đơn mẫu</button>
          <p id="rx-message" role="status"></p>
          <small>Ảnh tự chọn chỉ xử lý cục bộ. Chỉ gửi ảnh mẫu có sẵn đến VNPT khi bạn xác nhận.</small>
        </div>
      </section>
      <section class="card box">
        <h2>Văn bản để đối chiếu</h2>
        <label>Sửa lỗi đọc nếu cần
          <textarea id="sr-text" name="rawText" required maxlength="3000">${esc(picked.rawText)}</textarea>
        </label>
        <button class="btn primary wide" type="submit">${icon('FileText', 17)} Đọc và đối chiếu đơn</button>
      </section>
    </form>`,
  )}`
}
