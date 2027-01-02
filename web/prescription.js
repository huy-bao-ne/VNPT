import { clientHeaders } from './voice-client.js'

// Render only pixels to strip file metadata before OCR. No local file path is sent.
export function mountPrescription(samples, api) {
  const form = document.querySelector('#smartreader-form')
  if (!form) return
  const control = (id) => form.querySelector('#' + id)
  const input = control('rx-file'),
    canvas = control('rx-preview'),
    source = control('sr-text'),
    status = control('rx-message')
  const pick = control('sr-sample'),
    read = control('rx-read'),
    reset = control('rx-reset'),
    rotate = control('rx-turn')
  const current = () => samples.find((s) => s.id === pick.value)
  const controls = [input, pick, read, rotate, reset, form.querySelector('[type=submit]')]
  const cloud = control('rx-cloud')
  if (cloud) controls.push(cloud)
  function pending(on) {
    controls.forEach((c) => (c.disabled = on))
    source.readOnly = on
    form.dataset.pending = on ? 'yes' : ''
  }
  function mark() {
    form.dataset.edited = 'yes'
  }
  source.oninput = mark
  let ready = false
  async function draw(blob) {
    if (
      blob.size > 12 * 1024 * 1024 ||
      !['image/png', 'image/jpeg', 'image/webp'].includes(blob.type)
    )
      throw Error('Chọn ảnh PNG, JPEG hoặc WebP tối đa 12 MB.')
    const bitmap = await createImageBitmap(blob)
    try {
      const factor = Math.min(1, 1900 / Math.max(bitmap.width, bitmap.height))
      canvas.width = Math.round(bitmap.width * factor)
      canvas.height = Math.round(bitmap.height * factor)
      const ctx = canvas.getContext('2d')
      ctx.fillStyle = 'white'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
      canvas.hidden = false
      ready = true
    } finally {
      bitmap.close()
    }
  }
  async function load(file) {
    const sample = current()
    ready = false
    canvas.hidden = true
    pending(true)
    form.dataset.edited = file ? 'yes' : ''
    source.value = file ? '' : sample.rawText
    status.textContent = 'Đang mở ảnh…'
    const link = control('rx-link')
    link.href =
      '/api/prescriptions/image/' +
      sample.personId +
      '?portal=' +
      clientHeaders['X-CareLoop-Client']
    link.hidden = !!file
    if (cloud) cloud.hidden = !!file
    try {
      if (file) await draw(file)
      else {
        const result = await fetch(link.href)
        if (!result.ok) throw Error('Không mở được đơn mẫu. Có thể dùng văn bản.')
        await draw(await result.blob())
      }
      status.textContent = file
        ? 'Ảnh chưa được đọc. Bấm “Đọc chữ trên ảnh” hoặc tự nhập nội dung.'
        : 'Đang hiện văn bản mẫu có sẵn. Bấm “Đọc chữ trên ảnh” để thay bằng kết quả OCR.'
    } catch (e) {
      status.textContent = e.message
    } finally {
      pending(false)
      read.disabled = rotate.disabled = !ready
      if (cloud && !ready) cloud.hidden = true
    }
  }
  function restore() {
    input.value = ''
    load(null)
  }
  reset.onclick = restore
  pick.onchange = restore
  input.onchange = () => {
    if (input.files[0]) load(input.files[0])
  }
  if (cloud)
    cloud.onclick = async () => {
      if (
        cloud.hidden ||
        input.files.length ||
        !ready ||
        !confirm(
          'Gửi ảnh đơn giả lập gốc đang chọn đến VNPT SmartReader? Kết quả sẽ thay văn bản đang sửa, chưa cập nhật hồ sơ.',
        )
      )
        return
      pending(true)
      mark()
      status.textContent = 'VNPT SmartReader đang đọc đơn mẫu…'
      try {
        const result = await api('vnpt/smartreader/ocr', {
          sampleId: current().id,
          confirmed: true,
        })
        source.value = result.text
        status.textContent =
          'Đã đọc bằng VNPT. Kiểm tra lại từng dòng với ảnh gốc trước khi đối chiếu.'
      } catch (e) {
        status.textContent = e.message + ' Văn bản hiện tại được giữ nguyên.'
      } finally {
        pending(false)
      }
    }
  rotate.onclick = () => {
    if (cloud) cloud.hidden = true
    const copy = document.createElement('canvas')
    copy.width = canvas.width
    copy.height = canvas.height
    copy.getContext('2d').drawImage(canvas, 0, 0)
    canvas.width = copy.height
    canvas.height = copy.width
    const ctx = canvas.getContext('2d')
    ctx.translate(canvas.width, 0)
    ctx.rotate(Math.PI / 2)
    ctx.drawImage(copy, 0, 0)
    mark()
  }
  read.onclick = async () => {
    if (!ready) return
    pending(true)
    mark()
    status.textContent = 'Đang đọc chữ tiếng Việt trên máy…'
    source.value = ''
    try {
      const body = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
      if (!body || body.size > 6 * 1024 * 1024)
        throw Error('Ảnh sau chuyển đổi quá lớn. Cắt sát nội dung đơn rồi thử lại.')
      const response = await fetch('/api/prescriptions/ocr', {
        method: 'POST',
        headers: { 'Content-Type': 'image/png', ...clientHeaders },
        body,
        signal: AbortSignal.timeout(35000),
      })
      const data = await response.json()
      if (!response.ok) throw Error(data.error)
      source.value = data.text
      status.textContent =
        'Đã đọc bằng Tesseract. Kiểm tra tên, năm sinh, tên thuốc, số lượng và lịch hẹn trước khi đối chiếu.'
    } catch (e) {
      status.textContent = e.message + ' Có thể gõ lại nội dung.'
    } finally {
      pending(false)
    }
  }
  restore()
}
export function copyPrescription(form) {
  const canvas = form.querySelector('#rx-preview'),
    copy = document.querySelector('#rx-review')
  if (!copy || !canvas || canvas.hidden) return
  copy.width = canvas.width
  copy.height = canvas.height
  copy.getContext('2d').drawImage(canvas, 0, 0)
  copy.hidden = false
}
