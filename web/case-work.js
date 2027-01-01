export function workflow(c, staff, esc) {
  const minutes = Math.max(0, Math.floor(((c.taken || Date.now()) - c.created) / 60000))
  if (c.status === 'new')
    return '<p class="hint" role="status">Chưa tiếp nhận · Đã chờ ' + minutes + ' phút</p>'
  if (c.status !== 'taken') return ''
  return `<details class="suite" data-work="${c.id}"><summary>Phụ trách · ${esc(c.owner || 'Bác sĩ trực')} · Chờ ${minutes} phút</summary>
 <p>${c.reviewAt ? 'Theo dõi ' + esc(new Date(c.reviewAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })) : 'Chưa hẹn theo dõi'}</p>
 <label>Thao tác<select name="kind"><option value="assign">Phân công / chuyển phụ trách</option><option value="refer">Chuyển bác sĩ</option><option value="review_due">Hẹn theo dõi (giờ Việt Nam)</option><option value="result">Ghi kết quả</option></select></label>
 <label>Người nhận<select name="staff">${staff.map((s) => '<option>' + esc(s) + '</option>').join('')}</select></label>
 <label hidden>Thời gian<input type="datetime-local" name="due"></label>
 <label>Ghi nhận xử lý<textarea maxlength="360"></textarea></label><p role="status"></p><button data-work-save>Lưu vào nhật ký</button></details>`
}
export function bindWork(api, refresh, toast) {
  document.addEventListener('change', (e) => {
    const el = e.target.closest('[data-work]')
    if (!el || e.target.name !== 'kind') return
    el.querySelector('[name=staff]').parentElement.hidden = !['refer', 'assign'].includes(
      e.target.value,
    )
    el.querySelector('[name=due]').parentElement.hidden = e.target.value !== 'review_due'
  })
  document.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-work-save]')
    if (!b || b.disabled) return
    const el = b.closest('[data-work]'),
      get = (k) => el.querySelector(k).value.trim(),
      kind = get('[name=kind]'),
      note = get('textarea')
    const value =
      kind === 'review_due' ? Date.parse(get('[name=due]') + ':00+07:00') : get('[name=staff]')
    const status = el.querySelector('[role=status]')
    if (!note) {
      status.textContent = 'Nhập nội dung xử lý.'
      return
    }
    b.disabled = true
    try {
      await api('cases/' + el.dataset.work + '/note', { note, work: { kind, value } })
      status.textContent = 'Đã lưu'
      el.open = false
      toast('Đã ghi nhận xử lý')
      try {
        await refresh()
      } catch {
        toast('Đã lưu. Hãy tải lại danh sách.')
      }
    } catch (err) {
      status.textContent = err.message
      b.disabled = false
    }
  })
}
