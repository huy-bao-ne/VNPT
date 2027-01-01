// Các phân hệ mở rộng trên cổng CareLoop. Bác sĩ dùng lịch gọi, phác đồ và đơn thuốc.
// Quản trị viên dùng ca trực, kho dữ liệu, dịch vụ VNPT và đo kiểm:
// 1. Lịch gọi định kỳ & 4 bậc gọi nhỡ (S1) + Thông báo kiểm quyền (S6)
// 2. Kho dữ liệu tách biệt D1/D2, kho ghi âm mã hóa AES-256-GCM (D3/C3) & Nhật ký kiểm toán (G2/R1)
// 3. Quản trị phác đồ lâm sàng & lịch trực (C4)
// 4. Đo kiểm trực tiếp bộ 450 câu 3 miền, độ trễ chạy nháp (O1/O2) & Ma trận 27 thành phần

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
    ? `<div class="detail-body">
        <div class="between" style="gap:10px;flex-wrap:wrap;margin-bottom:12px">
          <div>
            <h3 style="margin:0;font-size:18px">${esc(picked.name)} <span class="mono">${pid(picked.personId)}</span></h3>
            <small style="color:var(--muted)">${esc(picked.condition)} · Nhịp gọi <b>${esc(picked.cadenceLabel)}</b> · ${picked.mode === 'extended' ? 'Thiết bị G2' : 'Điện thoại phổ thông'}</small>
          </div>
          ${stateBadge(picked.state, picked)}
        </div>

        <div class="patient-call-kpis">
          <div class="pck"><span>Tổng đã gọi</span><b>${picked.totalCalls}</b><small>lượt gọi AI</small></div>
          <div class="pck ok"><span>Đã nghe máy</span><b>${picked.answeredCalls}</b><small>${answerRate != null ? `Tỷ lệ ${answerRate}%` : 'Chưa có lượt'}</small></div>
          <div class="pck ${picked.missedTotal ? 'warn' : ''}"><span>Bỏ lỡ (S1)</span><b>${picked.missedTotal}</b><small>${picked.missedStreak ? `Chuỗi ${picked.missedStreak} lần liên tiếp` : 'Không bỏ lỡ gần đây'}</small></div>
          <div class="pck ${picked.lowMed ? 'amber' : ''}"><span>Thuốc ước tính</span><b>${picked.estimatedPillsLeft != null ? '~' + picked.estimatedPillsLeft + ' v' : '—'}</b><small>${picked.lowMed ? 'Sắp vơi trước hẹn' : 'Đủ tới tái khám'}</small></div>
        </div>

        <div class="s1-ladder-box ${picked.missedStreak ? 'has-missed' : ''}">
          <div class="between" style="gap:8px;flex-wrap:wrap;margin-bottom:8px">
            <b>${icon('ClockAlert', 15)} Theo dõi bỏ lỡ &amp; 4 bậc gọi nhắc S1</b>
            <small>${picked.missedStreak ? `Đang ở bậc ${picked.reminderStage}/4` : 'Đang nghe máy đều'}</small>
          </div>
          <div class="s1-steps">
            ${s1Steps
              .map(
                ([
                  stepNum,
                  label,
                ]) => `<div class="s1-step ${picked.reminderStage >= stepNum ? 'hit' : ''}">
                  <i>${stepNum}</i><span>${esc(label)}</span>
                </div>`,
              )
              .join('')}
          </div>
          <div class="s1-next-note">
            <span><b>Hành động kế tiếp:</b> ${esc(picked.nextAction)}</span>
            ${picked.lastCallAt ? `<small>Cuộc gần nhất: ${when(picked.lastCallAt)}</small>` : ''}
          </div>
        </div>

        ${
          picked.openCase
            ? `<div class="sched-case-banner">
                <div>
                  <b>${icon('Headphones', 15)} Đang chờ bác sĩ hỗ trợ (${code(picked.openCase.id)})</b>
                  <p>${esc(picked.openCase.issue)}${picked.openCase.quote ? ` — “${esc(picked.openCase.quote)}”` : ''}</p>
                </div>
                ${btn('focus', 'Mở ca xử lý', 'ArrowRight', 'btn primary', picked.openCase.id)}
              </div>`
            : ''
        }

        <div class="actions" style="gap:8px;flex-wrap:wrap;margin:12px 0 16px">
          ${picked.activeCallId ? btn('call', 'Xem cuộc gọi đang diễn ra', 'PhoneCall', 'btn primary', picked.activeCallId) : btn('start', 'Gọi cho bác ngay', 'PhoneOutgoing', 'btn primary', picked.personId)}
          ${btn('person', 'Mở bệnh án 12 tháng', 'UserRound', 'btn', picked.personId)}
          <a class="btn" href="/patient?person=${picked.personId}" target="_blank" rel="noopener">${icon('PhoneCall', 15)} Điện thoại bác này ↗</a>
        </div>

        <div class="between" style="margin-bottom:8px;gap:8px;flex-wrap:wrap">
          <h3 style="margin:0">Lịch sử trò chuyện của bác (${picked.recentCalls?.length || 0} cuộc gần nhất)</h3>
          <small style="color:var(--muted)">Bấm vào từng cuộc để xem nguyên văn hội thoại</small>
        </div>
        <div class="patient-convo-list">
          ${
            picked.recentCalls?.length
              ? picked.recentCalls
                  .map(
                    (
                      rc,
                    ) => `<button type="button" class="convo-card mood-${esc(rc.mood)}" data-do="call" data-id="${rc.id}">
                      <div class="between" style="gap:8px;flex-wrap:wrap">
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
        </div>

        <details class="outbox-drawer">
          <summary>${icon('Bell', 14)} Nhật ký thông báo S6 (Outbox · ${ctx.notifications.length} mục gần đây)</summary>
          <div class="audit-list" style="margin-top:8px">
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
        </details>
      </div>`
    : '<div class="detail-body"><div class="empty">Chọn một bệnh nhân bên trái để xem số cuộc gọi, bỏ lỡ S1 và lịch sử trò chuyện chi tiết.</div></div>'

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

    <div class="panels">
      <section class="card queue">
        <div class="panel-title">
          <h2><span>Lịch gọi định kỳ &amp; Gọi nhắc S1</span> <span class="count">${ctx.total}</span></h2>
          <small style="color:var(--muted)">Theo từng bệnh nhân</small>
        </div>
        <div class="table-wrap">
          ${pager}
          ${!ctx.total ? '<div class="empty" style="padding:24px 16px">Không có hồ sơ bệnh nhân nào khớp bộ lọc hiện tại.</div>' : ''}
          ${ctx.items
            .map(
              (
                it,
              ) => `<button type="button" class="sched-person-row ${picked?.personId === it.personId ? 'active' : ''}" data-do="sched-pick" data-id="${it.personId}">
                <div class="sched-p-main">
                  <b>${esc(it.name)} <span class="mono">${pid(it.personId)}</span></b>
                  <small>${esc(it.condition)} · ${esc(it.cadenceLabel)}</small>
                </div>
                <div class="sched-p-counts">
                  <span>Đã gọi <b>${it.totalCalls}</b> · Nghe <b>${it.answeredCalls}</b></span>
                  <span class="${it.missedTotal ? 'danger' : ''}">Bỏ lỡ <b>${it.missedTotal}</b>${it.missedStreak ? ` (bậc ${it.reminderStage})` : ''}</span>
                </div>
                ${stateBadge(it.state, it)}
              </button>`,
            )
            .join('')}
        </div>
      </section>
      <section class="card detail schedule-details">
        <div class="panel-title"><h2>Chi tiết cuộc gọi &amp; Lịch sử trò chuyện</h2></div>
        ${rightHtml}
      </section>
    </div>`
}

export function renderVaultPage(ctx, helpers) {
  const { esc, icon, btn, when, code } = helpers
  const st = ctx.storeCounts
  return `
    <section class="metrics">
      <div class="card metric"><span class="metric-label"><span>${icon('UserRound', 18)}</span>Kho D1 · Danh tính</span><span class="metric-value">${st.d1Records}<small class="sub-stat">Tách rời kho sức khỏe</small></span></div>
      <div class="card metric m2"><span class="metric-label"><span>${icon('HeartPulse', 18)}</span>Kho D2 · Ẩn danh</span><span class="metric-value">${st.d2Records}<small class="sub-stat">Chỉ nối bằng pseudoId</small></span></div>
      <div class="card metric m3"><span class="metric-label"><span>${icon('ShieldCheck', 18)}</span>Kho D3 · Ghi âm AES</span><span class="metric-value">${st.d3ActiveKeys}/${st.d3Clips}<small class="sub-stat">Đã hủy ${st.d3ShreddedKeys} khóa C3</small></span></div>
      <div class="card metric m1"><span class="metric-label"><span>${icon('Siren', 18)}</span>Gói RAM phiên (R1/S4)</span><span class="metric-value">${ctx.s4RamVault.activeInRam}<small class="sub-stat">Đã xóa sạch ${ctx.s4RamVault.erasedOnHangup + ctx.s4RamVault.releasedOnTake} gói</small></span></div>
    </section>
    <div class="panels">
      <section class="card queue">
        <div class="panel-title"><h2>Kho ghi âm mã hóa D3 & Kho khóa C3 (AES-256-GCM · ổ đĩa máy chủ)</h2></div>
        <div class="detail-body">
          <p class="hint">Mỗi đoạn âm thanh mã hóa bằng một khóa 256-bit riêng (hạn lưu 30 ngày theo Luật 91/2025/QH15 Điều 14). Hệ thống tự động quét hủy khóa &amp; xóa tệp quá hạn mỗi giờ; bấm <b>Hủy khóa C3</b> để hủy ngay lập tức. Chỉ bác sĩ được nghe, từ ca của người bệnh.</p>
          <div class="audit-list">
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
        </div>
      </section>
      <section class="card detail">
        <div class="panel-title"><h2>Nhật ký kiểm toán G2 / R1 <span class="count">${st.audits}</span></h2></div>
        <div class="detail-body">
          <div class="between" style="margin-bottom:10px">
            <small>Outbox N1: <b>${ctx.outboxStats.dispatched}</b> đã phát · <b>${ctx.outboxStats.pending}</b> đang chờ</small>
            <small>JWT G2 đã cấp: <b>${ctx.tokens.jwtIssued}</b></small>
          </div>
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
        </div>
      </section>
    </div>
    <section class="card retention">
      <div class="panel-title"><h2>Chính sách lưu trữ và xóa dữ liệu</h2><span class="count">Tự quét mỗi giờ</span></div>
      <div class="agents-scroll"><table class="agents-table"><thead><tr><th>Dữ liệu</th><th>Thời hạn</th><th>Khi hết hạn</th></tr></thead>
      <tbody>${ctx.retention.map((r) => `<tr><th scope="row">${esc(r.name)}</th><td>${r.days ? r.days + ' ngày' : 'Không tự xóa'}</td><td>${esc(r.how)}</td></tr>`).join('')}</tbody></table></div>
      <p class="hint">Bác sĩ xóa dữ liệu của một người bệnh ngay trong hồ sơ khi người đó rút đồng ý. Mỗi lần xóa được ghi vào nhật ký kiểm toán bằng mã ẩn danh.</p>
    </section>`
}

export function renderGovernancePage(ctx, helpers) {
  const { esc, icon, btn } = helpers
  const r = ctx.roster
  return `
    <div class="panels">
      <section class="card queue">
        <div class="panel-title"><h2>Bộ câu hỏi & Ngưỡng cảnh báo lâm sàng có phiên bản (C4)</h2></div>
        <div class="detail-body">
          <p class="hint">Bệnh viện mở rộng sang nhóm bệnh mới bằng cách duyệt thêm bộ câu hỏi (cho <b>A1/A2</b>) và ngưỡng cảnh báo (cho <b>S2/S3</b>) mà không phải huấn luyện lại mô hình.</p>
          ${ctx.protocols
            .map(
              (p) => `<div class="proto-card">
                <div class="between">
                  <div>
                    <b><span class="mono">${esc(p.code)}</span> · ${esc(p.disease)} (v${esc(p.version)})</b>
                    <small>Duyệt bởi ${esc(p.approvedBy)} · Cập nhật ${esc(p.updatedAt)}</small>
                  </div>
                  ${btn('editproto', 'Điều chỉnh ngưỡng', 'SlidersHorizontal', 'btn', p.code)}
                </div>
                <div class="vitals-grid">
                  <div><small>Vùng khóa mốc (21 lần đầu)</small><b>${p.safeSysMin}–${p.safeSysMax} mmHg</b></div>
                  <div><small>Ngưỡng mở ca ưu tiên</small><b>≥ ${p.alertSysMax} mmHg</b></div>
                  <div><small>Ngưỡng khẩn & CUSUM</small><b>≥ ${p.urgentSysMax} · h=${p.cusumH}</b></div>
                </div>
                <ul class="q-list">
                  ${p.questions.map((q) => `<li>“${esc(q)}”</li>`).join('')}
                </ul>
              </div>`,
            )
            .join('')}
        </div>
      </section>
      <section class="card detail">
        <div class="panel-title"><h2>Tiêu chí phân loại nguy cơ</h2><span class="count">${esc(ctx.risk.version)}</span></div>
        <div class="detail-body risk-criteria">
          <p class="load-notice">${icon('TriangleAlert', 16)}<span>Bản nháp cho hồ sơ mẫu. Cần chuyên gia y tế thẩm định trước khi dùng với bệnh nhân thật.</span></p>
          ${[...ctx.risk.levels]
            .reverse()
            .map(
              (l) =>
                `<div class="risk-rule"><span class="risk-tag risk-${esc(l.key)}"><i></i>${esc(l.label)}</span><p>${esc(l.rule)}</p></div>`,
            )
            .join('')}
          <details><summary>Dấu hiệu và bệnh nền liên quan (${ctx.risk.symptoms.length})</summary>
            <table><thead><tr><th>Dấu hiệu</th><th>Khi đứng riêng</th><th>Lên mức can thiệp khi có bệnh nền</th></tr></thead><tbody>
            ${ctx.risk.symptoms.map((s) => `<tr><td>${esc(s.label)}</td><td>${esc(s.level)}</td><td>${esc(s.relatedLabel || '—')}</td></tr>`).join('')}
            </tbody></table>
          </details>
        </div>
        <div class="panel-title"><h2>Ca trực hiện tại</h2></div>
        <div class="detail-body">
          <div class="facts">
            <div>Bác sĩ trực chính<b>${esc(r.primaryDoctor || 'Chưa đặt')}</b></div>
            <div>Bác sĩ dự phòng (sau 45 giây)<b>${esc(r.backupDoctor || 'Chưa đặt')}</b></div>
            <div>Trạm y tế phối hợp<b>${esc(r.healthStation || 'Chưa đặt')}</b></div>
            <div>Đường dây nóng<b>${esc(r.hospitalHotline || 'Chưa đặt')}</b></div>
          </div>
          <p class="hint">Quản trị viên cập nhật ca trực và đầu số.</p>
        </div>
      </section>
    </div>`
}

export function renderRosterPage(ctx, helpers) {
  const { esc, icon } = helpers
  const r = ctx.roster
  return `
    <div class="roster-page">
      <section class="card">
        <div class="panel-title"><h2>Lịch trực & Hiển thị tên cuộc gọi (Voice Brandname)</h2></div>
        <div class="detail-body">
          <form id="roster-form" class="gov-form">
            <label>Tên đơn vị y tế<input name="facilityName" value="${esc(r.facilityName || '')}" required maxlength="100"></label>
            <label>Tên hiển thị Voice Brandname (G1)<input name="voiceBrandname" value="${esc(r.voiceBrandname || '')}" required maxlength="40"></label>
            <label>Số cố định người bệnh lưu sẵn<input name="callerNumber" value="${esc(r.callerNumber || '')}" required maxlength="40"></label>
            <label>Bác sĩ trực chính (nhận ca S4/S5)<input name="primaryDoctor" value="${esc(r.primaryDoctor || '')}" required maxlength="80"></label>
            <label>Bác sĩ dự phòng<input name="backupDoctor" value="${esc(r.backupDoctor || '')}" required maxlength="80"></label>
            <label>Chuyển ca khẩn cho dự phòng sau (giây)<input name="backupEscalateSec" type="number" min="15" max="300" step="1" value="${esc(r.backupEscalateSec || 45)}" required></label>
            <fieldset class="monitor-form"><legend>Giám sát cuộc gọi trên web</legend>
              <p>Ngưỡng bản thử, cần chuyên gia y tế thẩm định trước khi dùng thật. Cảnh báo khẩn luôn gửi ngay, không chờ các mốc này.</p>
              ${ctx.monitor
                .map(
                  (m) =>
                    `<label>${esc(m.label)} ${m.key === 'callbackMax' ? '(lần)' : '(giây)'}<input name="${m.key}" type="number" min="${m.min}" max="${m.max}" step="1" value="${m.value}" required></label>`,
                )
                .join('')}
            </fieldset>
            <label>Trạm y tế phối hợp địa bàn<input name="healthStation" value="${esc(r.healthStation || '')}" required maxlength="80"></label>
            <label>Đường dây nóng bệnh viện<input name="hospitalHotline" value="${esc(r.hospitalHotline || '')}" required maxlength="40"></label>
            <button class="btn primary wide" type="submit">${icon('Check', 17)} Lưu cấu hình ca trực</button>
          </form>
        </div>
      </section>
    </div>`
}

export function renderBenchmarkPage(ctx, helpers) {
  const { esc, icon, btn } = helpers
  const rep = ctx.report
  const reg = rep?.s2Urgent.byRegion
  const tel = ctx.telemetry
  const ds = ctx.datasetsCatalog?.datasets || []
  if (!rep)
    return `<section class="card"><div class="panel-title"><h2>Ma trận 27 thành phần chức năng (4 khối chạy MVP)</h2></div><div class="detail-body"><p class="hint">Chưa chạy đo kiểm trong phiên này. Bạn có thể xem kho dữ liệu trước. Phép đo thủ công chỉ đánh giá các luật và mô phỏng trên máy.</p><div class="actions">${btn('go', 'Kho dữ liệu', 'FileText', 'btn', 'datasets')}${btn('rerunbench', 'Chạy đo kiểm cục bộ', 'Activity', 'btn primary')}</div>${ctx.architecture.map((a) => `<div class="arch-row"><span class="arch-code">${esc(a.code)}</span><div><b>${esc(a.name)}</b><small>${esc(a.group)}</small></div><span>${esc(a.mode)}</span></div>`).join('')}</div></section>`
  return `
    <section class="metrics">
      <div class="card metric m3"><span class="metric-label"><span>${icon('Siren', 18)}</span>450 câu 3 miền (S2)</span><span class="metric-value">${rep.s2Urgent.urgentTotal - rep.s2Urgent.urgentMissed}/${rep.s2Urgent.urgentTotal}<small class="sub-stat">Bỏ sót ${rep.s2Urgent.urgentMissed} · Báo nhầm ${rep.s2Urgent.falseAlarms}/${rep.s2Urgent.nonUrgentTotal}</small></span></div>
      <div class="card metric"><span class="metric-label"><span>${icon('ShieldCheck', 18)}</span>100 câu che PII (G3)</span><span class="metric-value">${rep.g3Privacy.piiLeaked} lộ<small class="sub-stat">Giữ ${rep.g3Privacy.testedTerms - rep.g3Privacy.drugsWronglyMasked}/${rep.g3Privacy.testedTerms} thuốc · ${rep.g3Privacy.avgRedactionMs}ms</small></span></div>
      <div class="card metric m2"><span class="metric-label"><span>${icon('HeartPulse', 18)}</span>CUSUM h=${rep.s3Cusum.thresholdH} (140 chuỗi)</span><span class="metric-value">${rep.s3Cusum.shift2SigmaRecallPct}%<small class="sub-stat">Báo nhầm ${rep.s3Cusum.falseAlarmPct}% · Cao sẵn ${rep.s3Cusum.highFromStartCaught}</small></span></div>
      <div class="card metric m1"><span class="metric-label"><span>${icon('ClipboardCheck', 18)}</span>Đối chứng 40 hội thoại</span><span class="metric-value">${rep.ablation40.careLoopCorrect}/${rep.ablation40.total}<small class="sub-stat">Bản 1-agent: ${rep.ablation40.baselineCorrect}/${rep.ablation40.total} (-${rep.ablation40.errorReduction} lỗi)</small></span></div>
    </section>
    <div class="panels">
      <section class="card queue">
        <div class="panel-title">
          <h2>Ma trận 27 thành phần chức năng (4 khối chạy MVP)</h2>
          <div class="actions">${btn('rerunbench', 'Đo lại toàn bộ', 'RefreshCw', 'btn')}</div>
        </div>
        <div class="table-wrap">
          ${ctx.architecture
            .map(
              (item) => `<div class="arch-row">
                <span class="arch-code">${esc(item.code)}</span>
                <div>
                  <b>${esc(item.name)}</b>
                  <small>${esc(item.group)} · ${esc(item.block)}</small>
                </div>
                <span class="pill p2"><i></i>${esc(item.mode)}</span>
              </div>`,
            )
            .join('')}
        </div>
      </section>
      <section class="card detail">
        <div class="panel-title"><h2>Kết quả Mục 4.3 & Bộ Dataset chuẩn</h2></div>
        <div class="detail-body">
          <p class="hint">Đã chạy các phép đo cục bộ trong <b>${rep.durationMs} ms</b>. Tách riêng kết quả Bắc · Trung · Nam theo Mục 6.2.</p>
          <div class="facts">
            ${Object.values(reg)
              .map(
                (b) =>
                  `<div>${icon('AudioLines', 16)} ${esc(b.label)} <b>Khẩn ${b.urgentCaught}/${b.urgentTotal} · Báo nhầm ${b.falseAlarms}/${b.nonUrgentTotal}</b></div>`,
              )
              .join('')}
            <div>${icon('ShieldCheck', 16)} 100 câu gài vượt quyền A2 <b>${rep.a2RoleBoundary.violations} vi phạm / ${rep.a2RoleBoundary.testedTraps}</b></div>
            <div>${icon('Pill', 16)} 60 tình huống đếm thuốc A6 <b>${rep.a6Pills.correct}/${rep.a6Pills.tested} đúng</b></div>
            <div>${icon('UserRoundCheck', 16)} Xác minh mô phỏng <b>${rep.verification.matched}/30 đúng nhánh · ${rep.verification.disclosures}/15 lộ thông tin</b></div>
            <div>${icon('FileText', 16)} Phiếu A4 <b>Phát hiện ${rep.summaries.rejectedErrors}/30 lỗi · Loại nhầm ${rep.summaries.rejectedValid}/30</b></div>
            <div>${icon('Clock3', 16)} Chạy nháp &amp; Chờ dứt lời <b>${tel.draftEngine.silenceThresholdMs}ms (bỏ nháp ${tel.draftEngine.dropRatePct}%) · 0,8s / 1,5s / 2,2s</b></div>
            <div>${icon('Radio', 16)} Tiếng đầu tiên &amp; Câu đệm (&gt;0,6s) <b>${tel.firstSoundMs?.count ? `P50 ${tel.firstSoundMs.p50}ms · P95 ${tel.firstSoundMs.p95}ms · ` : ''}Đã phát ${tel.draftEngine.fillerPlayed} câu đệm · “${esc(tel.draftEngine.sampleFiller)}”</b></div>
          </div>
          <h3>Danh mục dữ liệu và kế hoạch thu thập</h3>
          <div class="audit-list" style="max-height:240px;margin-bottom:12px">
            ${ds
              .map(
                (d) => `<button class="list" data-do="viewds" data-id="${esc(d.key)}">
                  <span><b>${esc(d.title)}</b><small class="mono">${esc(d.file)} · ${d.count} bản ghi</small></span>
                  ${icon('ChevronRight')}
                </button>`,
              )
              .join('')}
          </div>
          <div class="between" style="gap:8px;flex-wrap:wrap">
            <a class="btn wide" href="/metrics" target="_blank" rel="noopener">${icon('Activity', 17)} Mở /metrics (Prometheus O1)</a>
            <a class="btn wide" href="/openapi.yaml" target="_blank" rel="noopener">${icon('FileText', 17)} Mở OpenAPI 3.1 (WSO2 G2)</a>
          </div>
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
    ${kind === 'tts' && state === 'configured' ? `<div style="margin-top:10px">${btn('testtts', 'Nghe thử giọng VNPT thật', 'Volume2', 'btn wide')}</div>` : ''}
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
  return `<section class="card connection-panel" aria-label="Cấu hình tích hợp VNPT">
   <div class="between" style="gap:10px;flex-wrap:wrap">
     <h2>Cấu hình tích hợp</h2>
     <div class="actions" style="flex-wrap:wrap">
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
    <section class="metrics">
      <div class="card metric"><span class="metric-label"><span>${icon('Radio', 18)}</span>Hệ sinh thái VNPT</span><span class="metric-value">7 lớp<small class="sub-stat">Sovereign AI · Việt Nam</small></span></div>
      <div class="card metric m3"><span class="metric-label"><span>${icon('Hospital', 18)}</span>Đồng bộ VNPT HIS</span><span class="metric-value">${c.hisSyncs}<small class="sub-stat">${c.profiles} hồ sơ ngoại trú</small></span></div>
      <div class="card metric m2"><span class="metric-label"><span>${icon('FileText', 18)}</span>Đơn đã xác nhận</span><span class="metric-value">${c.smartReaderScans}<small class="sub-stat">Đã cập nhật A6/D2</small></span></div>
      <div class="card metric m1"><span class="metric-label"><span>${icon('ShieldCheck', 18)}</span>Cấu hình đám mây</span><span class="metric-value">${esc(ctx.cloud.region)}<small class="sub-stat">${c.d3Clips} tệp D3 · ${c.vnCallbotRuns} lô vnCallbot</small></span></div>
    </section>
    ${connectionPanel(ctx.setup, helpers)}
    <div class="panels">
      <section class="card queue">
        <div class="panel-title"><h2>Dịch vụ và dữ liệu sử dụng</h2></div>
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
        </div>
      </section>
      <section class="card detail">
        <div class="panel-title"><h2>Trung tâm chạy thử API VNPT thật</h2></div>
        <div class="detail-body">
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
          </div>

          <div class="vnpt-lab-block">
            <h3>${icon('UserRoundCheck', 16)} VNPT eKYC · Xác thực tại quầy &amp; nhân sự</h3>
            <p class="hint" style="margin:4px 0 6px"><b>Ranh giới Mục 6.2:</b> Chỉ dùng trực tiếp tại quầy tiếp đón hoặc xác thực nhân sự y tế. Cuộc gọi điện thoại CareLoop <b>tuyệt đối không bao giờ hỏi tiền, mã OTP hay số CCCD/giấy tờ</b>.</p>
            <p class="hint" style="margin:0 0 10px">Gọi thật <code>file-service/v1/addFile</code>, <code>card/liveness</code>, tùy chọn <code>ocr/id</code> và <code>face/compare</code>. Không lưu ảnh hoặc số CCCD thô trong CareLoop.</p>
            <div class="vnpt-actions" style="margin-bottom:10px">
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
          </div>

          <details class="vnpt-lab-block">
            <summary style="cursor:pointer;font-weight:650">VNPT SmartBot · Hội thoại đã che danh tính G3</summary>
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
            <form id="smartbot-form" class="gov-form" style="margin-top:10px">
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
          </details>

          <h3>Đồng bộ VNPT HIS</h3>
          <p class="hint">Thử một số riêng bằng <code>npm run phone:check</code> trên máy chủ. Xem deploy/PHONE.md để xin quyền gọi ra. Không dùng chiến dịch hồ sơ mẫu để thử điện thoại. HIS chỉ phục vụ đồng bộ bệnh viện.</p>
          <div class="vnpt-actions">
            ${btn('hispull', 'Đồng bộ lịch hẹn từ VNPT HIS', 'RefreshCw', 'btn primary wide')}
          </div>
          <p class="hint" style="margin-top:12px">Kho D3 lưu trên ổ đĩa máy chủ. Thông số S3 hiện chỉ là cấu hình dự kiến.</p>
          <h3>Nhật ký kết nối dịch vụ VNPT</h3>
          <div class="audit-list" style="max-height:280px">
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
          </div>
        </div>
      </section>
    </div>`
}

export function renderPrescriptionPage(ctx, helpers) {
  const { esc, icon } = helpers
  return `
    <div class="roster-page">
      <section class="card">
        <div class="panel-title"><h2>Đối chiếu đơn thuốc · OCR tiếng Việt</h2><small>Đã xác nhận ${ctx.confirmed} đơn</small></div>
        <div class="detail-body">
          <form id="smartreader-form" class="gov-form">
            <label>Chọn hồ sơ và đơn mẫu
              <select id="sr-sample" name="sampleId">
                ${ctx.samples.map((s) => `<option value="${esc(s.id)}">${esc(s.title)}</option>`).join('')}
              </select>
            </label>
            <div class="rx-tools">
              <canvas id="rx-preview" hidden aria-label="Ảnh đơn đang xử lý"></canvas>
              <div class="rx-controls"><button id="rx-read" type="button" class="btn">Đọc chữ trên ảnh</button>${ctx.setup.smartReader?.imageOcr ? '<button id="rx-cloud" class="btn" type="button">Đọc mẫu bằng VNPT</button>' : ''}<button id="rx-turn" type="button" class="btn">Xoay 90°</button><a class="btn" id="rx-link" download>Tải ảnh mẫu</a></div>
              <label>Chọn ảnh đơn giả lập khác<input id="rx-file" type="file" accept="image/png,image/jpeg,image/webp"></label>
              <button id="rx-reset" type="button" class="link">Dùng lại đơn mẫu</button>
              <p id="rx-message" role="status"></p>
              <small>Ảnh tự chọn chỉ xử lý cục bộ. Chỉ gửi ảnh mẫu có sẵn đến VNPT khi bạn xác nhận.</small>
            </div>
            <label>Văn bản để đối chiếu · Sửa lỗi đọc nếu cần
              <textarea id="sr-text" name="rawText" required maxlength="3000">${esc(ctx.samples[0].rawText)}</textarea>
            </label>
            <button class="btn primary wide" type="submit">${icon('FileText', 17)} Đọc và đối chiếu đơn</button>
          </form>
        </div>
      </section>
    </div>`
}
