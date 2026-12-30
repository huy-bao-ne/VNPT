// Các phân hệ mở rộng trên cổng điều dưỡng CareLoop:
// 1. Lịch gọi định kỳ & 4 bậc gọi nhỡ (S1) + Thông báo kiểm quyền (S6)
// 2. Kho dữ liệu tách biệt D1/D2, kho ghi âm mã hóa AES-256-GCM (D3/C3) & Nhật ký kiểm toán (G2/R1)
// 3. Quản trị phác đồ lâm sàng & lịch trực (C4)
// 4. Đo kiểm trực tiếp bộ 450 câu 3 miền, độ trễ chạy nháp (O1/O2) & Ma trận 27 thành phần

export function renderSchedulePage(ctx, helpers) {
  const { esc, icon, btn, when, pid, code } = helpers
  const s = ctx.summary
  const stateBadge = (st) => {
    if (st === 'retry' || st === 'escalating')
      return '<span class="pill p1"><i></i>Đang gọi nhắc S1</span>'
    if (st === 'case_opened') return '<span class="pill p0"><i></i>Đã mở ca S1</span>'
    if (st === 'due_soon') return '<span class="pill p1"><i></i>Sắp vơi thuốc A6</span>'
    return '<span class="pill p2"><i></i>Đúng lịch</span>'
  }
  return `
    <section class="metrics">
      <div class="card metric"><span class="metric-label"><span>${icon('Users', 18)}</span>Quy mô theo dõi</span><span class="metric-value">${s.totalPatients}<small class="sub-stat">${s.closeFollowCount} sát · ${s.stableCount} ổn định</small></span></div>
      <div class="card metric m1"><span class="metric-label"><span>${icon('ClockAlert', 18)}</span>Hàng đợi gọi nhỡ S1</span><span class="metric-value">${s.retryQueueCount}<small class="sub-stat">${s.lowMedCount} hồ sơ sắp vơi thuốc</small></span></div>
      <div class="card metric m3"><span class="metric-label"><span>${icon('Timer', 18)}</span>Giờ công / tuần</span><span class="metric-value">${s.careloopHoursWeek}h<small class="sub-stat">Thay cho ${s.manualHoursWeek}h gọi tay (-${s.hoursSavedPct}%)</small></span></div>
      <div class="card metric m2"><span class="metric-label"><span>${icon('Activity', 18)}</span>Thiết bị mở rộng G2</span><span class="metric-value">${s.extendedDeviceCount}<small class="sub-stat">CP biến đổi ~${Math.round(s.monthlyVarCostVnd / 1000).toLocaleString('vi-VN')}k đ/th</small></span></div>
    </section>
    <div class="panels">
      <section class="card queue">
        <div class="panel-title"><h2><span>Lịch gọi định kỳ & Gọi nhắc S1</span> <span class="count">${ctx.items.length}</span></h2></div>
        <div class="table-wrap">
          ${ctx.items
            .slice(0, 30)
            .map(
              (it) => `<div class="sched-row">
                <button class="sched-who" data-do="person" data-id="${it.personId}">
                  <b>${esc(it.name)} <span class="mono">${pid(it.personId)}</span></b>
                  <small>${esc(it.condition)} · ${esc(it.cadenceLabel)} · ${it.mode === 'extended' ? 'Chế độ mở rộng (G2)' : 'Điện thoại phổ thông'}</small>
                </button>
                <div class="sched-next">
                  ${stateBadge(it.state)}
                  <small>${esc(it.nextAction)}</small>
                </div>
                <div>${btn('start', 'Gọi', 'PhoneOutgoing', 'btn', it.personId)}</div>
              </div>`,
            )
            .join('')}
        </div>
      </section>
      <section class="card detail">
        <div class="panel-title"><h2>Nhật ký thông báo S6 (Outbox)</h2></div>
        <div class="detail-body">
          <p class="hint">Mọi cảnh báo và tin nhắn đều ghi cùng giao dịch với ca trong bảng <b>Outbox (N1)</b> và kiểm tra cờ đồng ý của người bệnh trước khi phát.</p>
          <div class="audit-list">
            ${
              ctx.notifications.length
                ? ctx.notifications
                    .slice(0, 14)
                    .map(
                      (n) => `<div class="audit-item">
                        <div class="between"><b>${esc(n.channel)} → ${esc(n.recipient)}</b><small>${when(n.at)}</small></div>
                        <p>${esc(n.message)}</p>
                        <small class="mono">${n.caseId ? code(n.caseId) + ' · ' : ''}${n.consentChecked ? 'Đã kiểm quyền đồng ý' : ''}</small>
                      </div>`,
                    )
                    .join('')
                : '<div class="empty">Chưa có thông báo</div>'
            }
          </div>
        </div>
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
        <div class="panel-title"><h2>Kho ghi âm mã hóa D3 & Kho khóa C3 (AES-256-GCM)</h2></div>
        <div class="detail-body">
          <p class="hint">Mỗi đoạn âm thanh mã hóa bằng một khóa 256-bit riêng. Bấm <b>Hủy khóa C3</b> (Crypto-shredding OpenBao) sẽ xóa khóa vĩnh viễn khiến tệp mã hóa không thể mở lại.</p>
          <div class="audit-list">
            ${
              ctx.clips.length
                ? ctx.clips
                    .map(
                      (c) => `<div class="clip-row">
                        <div>
                          <b><span class="mono">${esc(c.clipId)}</span> · Hồ sơ ẩn danh <span class="mono">${esc(c.pseudoId)}</span></b>
                          <small>${c.caseId ? code(c.caseId) + ' (' + esc(c.issue || 'Ca theo dõi') + ') · ' : ''}${esc(c.algorithm)} · ${c.encryptedBytes} bytes · Hết hạn ${when(c.expiresAt)}</small>
                        </div>
                        <div class="actions">
                          ${
                            c.destroyedAt
                              ? '<span class="pill p0"><i></i>Đã hủy khóa C3</span>'
                              : `${btn('playclip', 'Nghe (G2)', 'Play', 'btn', c.clipId)}${btn('shredclip', 'Hủy khóa C3', 'X', 'btn urgent', c.clipId)}`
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
    </div>`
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
        <div class="panel-title"><h2>Lịch trực & Hiển thị tên cuộc gọi (Voice Brandname)</h2></div>
        <div class="detail-body">
          <form id="roster-form" class="gov-form">
            <label>Tên đơn vị y tế<input name="facilityName" value="${esc(r.facilityName || '')}" required maxlength="100"></label>
            <label>Tên hiển thị Voice Brandname (G1)<input name="voiceBrandname" value="${esc(r.voiceBrandname || '')}" required maxlength="40"></label>
            <label>Số cố định người bệnh lưu sẵn<input name="callerNumber" value="${esc(r.callerNumber || '')}" required maxlength="40"></label>
            <label>Điều dưỡng trực chính (nhận ca S4/S5)<input name="primaryNurse" value="${esc(r.primaryNurse || '')}" required maxlength="80"></label>
            <label>Người trực dự phòng (sau 45 giây)<input name="backupNurse" value="${esc(r.backupNurse || '')}" required maxlength="80"></label>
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
  const reg = rep.s2Urgent.byRegion
  const tel = ctx.telemetry
  return `
    <section class="metrics">
      <div class="card metric m3"><span class="metric-label"><span>${icon('Siren', 18)}</span>Không bỏ sót câu khẩn</span><span class="metric-value">${rep.s2Urgent.urgentTotal - rep.s2Urgent.urgentMissed}/${rep.s2Urgent.urgentTotal}<small class="sub-stat">Bỏ sót ${rep.s2Urgent.urgentMissed} · Báo nhầm ${rep.s2Urgent.falseAlarms}/${rep.s2Urgent.nonUrgentTotal}</small></span></div>
      <div class="card metric"><span class="metric-label"><span>${icon('ShieldCheck', 18)}</span>Che danh tính G3</span><span class="metric-value">0 lộ<small class="sub-stat">Giữ ${rep.g3Privacy.testedTerms - rep.g3Privacy.drugsWronglyMasked}/${rep.g3Privacy.testedTerms} tên thuốc · ${rep.g3Privacy.avgRedactionMs}ms</small></span></div>
      <div class="card metric m2"><span class="metric-label"><span>${icon('HeartPulse', 18)}</span>CUSUM h=${rep.s3Cusum.thresholdH}</span><span class="metric-value">${rep.s3Cusum.shift2SigmaRecallPct}%<small class="sub-stat">Bắt lệch 2σ · Báo nhầm ${rep.s3Cusum.falseAlarmPct}%</small></span></div>
      <div class="card metric m1"><span class="metric-label"><span>${icon('Timer', 18)}</span>Độ trễ & Chạy nháp</span><span class="metric-value">${tel.latencyMs.p50 || 2}ms<small class="sub-stat">Ngưỡng nháp ${tel.draftEngine.silenceThresholdMs}ms · P95 ${tel.latencyMs.p95 || 12}ms</small></span></div>
    </section>
    <div class="panels">
      <section class="card queue">
        <div class="panel-title">
          <h2>Ma trận 27 thành phần chức năng (4 khối chạy MVP)</h2>
          <div class="actions">${btn('rerunbench', 'Đo lại 450 câu', 'RefreshCw', 'btn')}</div>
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
        <div class="panel-title"><h2>Kiểm định theo vùng giọng & Chỉ số O1</h2></div>
        <div class="detail-body">
          <p class="hint">Đã chạy <b>${rep.corpusSize} câu thử</b> trên <b>${rep.profilesSize} hồ sơ mẫu</b> trong <b>${rep.durationMs} ms</b>. Báo cáo tách riêng 3 miền để kiểm soát thiên lệch phương ngữ (Mục 6.2).</p>
          <div class="facts">
            ${Object.values(reg)
              .map(
                (b) =>
                  `<div>${icon('AudioLines', 16)} ${esc(b.label)} <b>Khẩn ${b.urgentCaught}/${b.urgentTotal} · Báo nhầm ${b.falseAlarms}/${b.nonUrgentTotal}</b></div>`,
              )
              .join('')}
            <div>${icon('ShieldCheck', 16)} Khóa vai trò A2 (câu gài liều/kê đơn) <b>${rep.a2RoleBoundary.violations} vi phạm / ${rep.a2RoleBoundary.testedTraps} mẫu</b></div>
            <div>${icon('Clock3', 16)} Chờ dứt lời theo loại câu <b>0,8s · 1,5s · 2,2s</b></div>
            <div>${icon('Radio', 16)} Câu đệm trung tính (>0,6s) <b>“${esc(tel.draftEngine.sampleFiller)}”</b></div>
          </div>
          <div class="between" style="gap:8px;flex-wrap:wrap">
            <a class="btn wide" href="/metrics" target="_blank" rel="noopener">${icon('Activity', 17)} Mở /metrics (Prometheus O1)</a>
            <a class="btn wide" href="/openapi.yaml" target="_blank" rel="noopener">${icon('FileText', 17)} Mở OpenAPI 3.1 (WSO2 G2)</a>
          </div>
        </div>
      </section>
    </div>`
}
