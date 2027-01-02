import { recordVoice } from './voice-client.js'
import { AGES, DEVICES, MANNERS, withManners } from './field.js'
let directory, plan, slots, recorder, preview, validated, objectURL, corpora, mode, toVnpt
const MODES = {
  roleplay: { folder: 'CareLoop-Roleplay', title: 'Thu giọng đóng vai' },
  sentences: { folder: 'CareLoop-Sentences', title: 'Thu câu nói theo vùng' },
  answers: { folder: 'CareLoop-Answers', title: 'Thu 300 câu thực địa' },
  medicines: { folder: 'CareLoop-Medicines', title: 'Thu 150 câu tên thuốc' },
  voices: { folder: 'CareLoop-Voices', title: 'Thu 450 bản giọng thật' },
}
// Ba bộ thu theo điều kiện thực địa: cùng người đọc, cùng cách chuẩn bị, cùng ô cho phép gửi VNPT.
const inField = (m) => m === 'answers' || m === 'medicines' || m === 'voices'
const NOISES = {
  quiet: 'phòng yên tĩnh',
  fan: 'bật quạt',
  tv: 'bật tivi',
  road: 'có tiếng xe',
  talker: 'có người nói xen',
}
const choice = (id, label, options, picked) =>
  `<select id="${id}" aria-label="${label}"><option value="">${label}</option>${Object.entries(
    options,
  )
    .map(([k, name]) => `<option value="${k}" ${k === picked ? 'selected' : ''}>${name}</option>`)
    .join('')}</select>`
let about = { ageGroup: '', device: '' }
const DISTANCES = { near: '20 cm', arm: '60 cm', far: '2 m' }
function chooseMode(next) {
  if (next === mode) return
  mode = next
  plan = corpora[mode]
  slots = inField(mode) ? corpora.readers : corpora.slots
  if (!slots.some((s) => s.id === speaker)) speaker = slots[0].id
  present = new Set()
  directory = null
  turnId = ''
}
let present = new Set(),
  speaker = 'GV-001',
  turnId = ''
const $ = (s) => document.querySelector(s)
const regions = { north: 'Bắc', central: 'Trung', south: 'Nam' }
export function renderDataRoom(ctx, { esc, icon, btn }) {
  const list = ctx.datasets
  const groups = ['Tham chiếu y khoa VN', 'Hồ sơ mẫu', 'Kịch bản', 'Mô phỏng', 'Kế hoạch']
  const most = Math.max(...list.map((d) => d.count))
  return `<div class="data-room">
 <section class="card box dark data-banner">
  <div class="box-head"><div><small>ĐỀ ÁN · MỤC 4.3 VÀ 6.1</small><h2>Hồ sơ và dữ liệu hội thoại</h2>
  <p>${list.length} bộ dữ liệu · ${ctx.totalRecords - ctx.planned} mục mẫu và mô phỏng · ${ctx.planned} mục kế hoạch</p></div>
  <div class="actions">${btn('capture', 'Thu 200 lượt thoại', 'Mic', 'btn primary', 'roleplay')}${btn('capture', 'Thu 300 câu thực địa', 'Mic', 'btn', 'answers')}${btn('capture', 'Thu 150 câu tên thuốc', 'Mic', 'btn', 'medicines')}${btn('capture', 'Thu 450 giọng thật', 'Mic', 'btn', 'voices')}${btn('capture', 'Thu 450 câu', 'AudioLines', 'btn', 'sentences')}</div></div>
  <div class="data-share" aria-hidden="true">${groups
    .map((g, i) =>
      list
        .filter((d) => d.kind === g)
        .map((d) => `<i class="k${i}" style="flex-grow:${d.count}"></i>`)
        .join(''),
    )
    .join('')}</div>
  <p class="data-key">${groups.map((g, i) => `<span><i class="k${i}"></i>${g}, ${list.filter((d) => d.kind === g).reduce((n, d) => n + d.count, 0)} mục</span>`).join('')}</p>
 </section>
 <section class="card box">
 <h2>Các bộ dữ liệu</h2>
 ${groups
   .map(
     (group) =>
       `<div><h3 class="data-group">${group}</h3>${list
         .filter((d) => d.kind === group)
         .map(
           (d) => `
 <button data-do="viewds" data-id="${esc(d.key)}" class="dataset">
 <span><b>${esc(d.title)}</b><small>${esc(d.note)}</small></span>
 <span class="ds-count"><strong>${d.count}</strong><i aria-hidden="true"><u style="width:${(d.count / most) * 100}%"></u></i></span>
 <small>${d.unique < d.count ? d.unique + ' nội dung riêng · ' : ''}Xem dữ liệu</small>${icon('ChevronRight', 18)}</button>`,
         )
         .join('')}</div>`,
   )
   .join('')}
 </section>
 <section class="card box soft"><h2>Giọng thật cần thu riêng</h2>
 <p>Bộ thực địa cần 30 người, mỗi miền 10 người, mỗi người 10 câu, ưu tiên người lớn tuổi. Bộ đóng vai cần 10 người từ 60 tuổi. Không tính văn bản hoặc âm mẫu vào tiến độ. Bản thu nằm trong thư mục do bạn chọn.</p>
 </section>
 </div>`
}
export async function browse(id, { api, modal, esc, btn }) {
  modal(
    'Kho dữ liệu',
    `<form id="dataset-search" class="data-search"><input type="search" placeholder="Tìm theo mã, nội dung, nhãn…" aria-label="Tìm trong dữ liệu" maxlength="120"><button class="btn primary">Tìm</button></form><div id="data-records"></div>`,
    'data-dialog',
  )
  const form = $('#dataset-search'),
    root = $('#data-records')
  let query = '',
    sequence = 0
  async function show(page) {
    const ticket = ++sequence
    try {
      const ds = await api('datasets?' + new URLSearchParams({ name: id, page, q: query }))
      if (!root.isConnected || ticket !== sequence) return
      $('dialog h2').textContent = ds.title
      root.innerHTML = `<p class="hint">${esc(ds.note)}</p>
 <div class="between"><span>${ds.matched} mục · Trang ${ds.page}/${ds.pages}</span>
 <div><button class="btn" id="prev-data" ${ds.page === 1 ? 'disabled' : ''}>Trước</button> <button class="btn" id="next-data" ${ds.page === ds.pages ? 'disabled' : ''}>Sau</button></div></div>
 <div class="data-results">${ds.data.map((row) => `<details><summary><b>${esc(row.id)}</b> ${esc(row.text || row.title || row.name || row.label || row.turns?.join(' → ') || row.lines?.[0]?.summary || row.mode || regions[row.region])}</summary><pre>${esc(JSON.stringify(row, null, 2))}</pre></details>`).join('') || '<p>Không có mục phù hợp.</p>'}</div>
 <a class="btn wide" download="${esc(id)}.json" href="/api/datasets?portal=admin&name=${encodeURIComponent(id)}">Tải toàn bộ JSON · ${ds.count} mục</a>`
      $('#prev-data').onclick = () => show(ds.page - 1)
      $('#next-data').onclick = () => show(ds.page + 1)
    } catch (e) {
      root.textContent = e.message
    }
  }
  form.onsubmit = (e) => {
    e.preventDefault()
    query = form.querySelector('input').value
    show(1)
  }
  await show(1)
}
function release() {
  recorder?.abort()
  recorder = null
  if (objectURL) URL.revokeObjectURL(objectURL)
  objectURL = null
  preview = null
}
async function openFolder() {
  const picked = await window.showDirectoryPicker({ mode: 'readwrite' })
  const folder = await picked.getDirectoryHandle(MODES[mode].folder, { create: true })
  const found = new Set()
  for (const slot of slots) {
    let sub
    try {
      sub = await folder.getDirectoryHandle(slot.id)
    } catch (e) {
      if (e.name === 'NotFoundError') continue
      throw e
    }
    const expected = new Set(plan.filter((p) => p.speakerId === slot.id).map((p) => p.id))
    for await (const [file, handle] of sub.entries()) {
      const id = file.replace(/\.wav$/, '')
      if (handle.kind !== 'file' || file !== id + '.wav' || !expected.has(id)) continue
      try {
        const meta = JSON.parse(
          await (await (await sub.getFileHandle(id + '.json')).getFile()).text(),
        )
        const wave = await handle.getFile()
        if (
          meta.speakerId === slot.id &&
          meta.id === id &&
          ['signed', 'recorded'].includes(meta.consent) &&
          meta.bytes === wave.size &&
          wave.size > 44
        )
          found.add(id)
      } catch (e) {
        if (e.name !== 'NotFoundError' && !(e instanceof SyntaxError)) throw e
      }
    }
  }
  directory = folder
  present = found
  validated = null
  turnId = ''
}
async function write(folder, name, value) {
  const handle = await folder.getFileHandle(name, { create: true })
  const stream = await handle.createWritable()
  try {
    await stream.write(value)
    await stream.close()
  } catch (e) {
    await stream.abort().catch(() => {})
    throw e
  }
}
export async function capture({ api, modal, esc }, nextMode) {
  if (!corpora) {
    const [a, b, c, d, e, f] = await Promise.all(
      [
        'voice_plan',
        'speaker_plan',
        'sentences_450',
        'field_300',
        'voice_medicines',
        'voice_450',
      ].map((name) => api('datasets?name=' + name)),
    )
    const people = b.data
    const counts = { north: 0, central: 0, south: 0 }
    const sentences = c.data.map((row) => {
      const pool = people.filter((s) => s.region === row.region)
      const i = counts[row.region]++
      return {
        id: 'CAU-' + row.id,
        speakerId: pool[i % pool.length].id,
        region: row.region,
        dialogueId: 'S2',
        turn: row.id,
        text: row.text,
        question: 'Đọc câu giả lập theo giọng tự nhiên. Không dùng thông tin thật.',
        pace: 'natural',
      }
    })
    // Gom câu cùng môi trường và khoảng cách để người đọc không phải đổi chỗ liên tục.
    const order = (r) =>
      Object.keys(NOISES).indexOf(r.noise) * 3 + Object.keys(DISTANCES).indexOf(r.distance)
    const prepare = (rows) =>
      withManners(rows)
        .map((r) => ({ ...r, dialogueId: r.id, turn: r.id.slice(3), pace: r.manner }))
        .sort((x, y) => order(x) - order(y))
    const [answers, medicines] = [prepare(d.data), prepare(e.data)]
    // Đợt thu trước đọc trước. Khoảng cách micro là 60 cm cho cả bộ.
    const voices = prepare(
      f.data.map((r) => ({
        ...r,
        text: r.referenceText,
        expect: r.expectedIntent,
        noise: r.environment,
        distance: 'arm',
        question: r.scenarioName + ' · đợt ' + r.batch,
      })),
    ).sort((x, y) => x.batch - y.batch)
    const readers = [...new Map(answers.map((r) => [r.speakerId, r.region]))]
      .map(([id, region]) => ({ id, region }))
      .sort((x, y) => x.id.localeCompare(y.id))
    corpora = { roleplay: a.data, sentences, answers, medicines, voices, slots: people, readers }
  }
  chooseMode(nextMode)
  const roleplay = mode === 'roleplay'
  const answers = inField(mode)
  validated = null
  toVnpt = false
  modal(MODES[mode].title, '<div id="roleplay"></div>', 'data-dialog')
  const root = $('#roleplay'),
    dialog = $('dialog')
  dialog.addEventListener(
    'close',
    () => {
      release()
      validated = null
    },
    { once: true },
  )
  const notify = (t) => {
    if (root.isConnected) root.querySelector('.record-status').textContent = t
  }
  function draw() {
    release()
    const items = plan.filter((p) => p.speakerId === speaker)
    const turn =
      items.find((p) => p.id === turnId) || items.find((p) => !present.has(p.id)) || items[0]
    turnId = turn.id
    const done = items.filter((p) => present.has(p.id)).length
    const completed = new Set(plan.filter((p) => present.has(p.id)).map((p) => p.dialogueId))
    const totalDialogs = [...completed].filter((id) =>
      plan.filter((r) => r.dialogueId === id).every((r) => present.has(r.id)),
    ).length
    root.innerHTML = `<div class="data-notice"><div><b>${directory ? present.size + '/' + plan.length + ' lượt' + (roleplay ? ' · ' + totalDialogs + '/40 hội thoại đủ 5 lượt' : answers ? ' · ' + { answers: 'Bộ thực địa', medicines: 'Bộ tên thuốc', voices: 'Bộ 450 giọng thật' }[mode] : ' · Bộ câu S2') : 'Chưa chọn thư mục lưu'}</b>
 <p>Chỉ đọc lời giả lập. WAV và thông tin đồng ý được lưu cục bộ dưới dạng tệp chưa mã hóa. Chọn thư mục riêng, không đồng bộ lên mạng. Không lưu tên thật.</p></div>
 <button class="btn" id="choose-folder">${directory ? 'Đổi thư mục' : 'Chọn thư mục'}</button></div>
 <div class="data-search">
 <select aria-label="Mã người đọc" id="slot">${slots.map((s) => `<option value="${s.id}" ${s.id === speaker ? 'selected' : ''}>${s.id} · ${regions[s.region]}</option>`).join('')}</select>
 <select aria-label="Lượt nói" id="line">${items.map((p) => `<option value="${p.id}" ${p.id === turnId ? 'selected' : ''}>${present.has(p.id) ? '✓ ' : ''}${answers ? p.id + ' · ' + NOISES[p.noise] + ' · ' + DISTANCES[p.distance] : p.dialogueId + ' · Lượt ' + p.turn}</option>`).join('')}</select></div>
 <div class="script"><small>${esc(speaker)} · ${directory ? done + '/' + items.length + ' lượt · ' : ''}${answers ? '' : { natural: 'Đọc tự nhiên', slow: 'Đọc chậm', pause: 'Nói ngập ngừng' }[turn.pace]}</small>
 ${answers ? `<p><b>Chuẩn bị:</b> ${NOISES[turn.noise]}, micro cách miệng ${DISTANCES[turn.distance]}</p><p><b>Cách nói:</b> ${MANNERS[turn.pace]}</p>` : ''}<p>${esc(turn.question)}</p><h3>${esc(turn.text)}</h3></div>
 <label class="consent-box">Người tham gia ${answers ? 'từ 18 tuổi' : 'từ 60 tuổi'} đã đồng ý và có thể dừng bất kỳ lúc nào.
 <select id="consent" aria-label="Hình thức đồng ý"><option value="">Chưa xác nhận</option><option value="signed">Đã có phiếu ký</option><option value="recorded">Đã có bản ghi đồng ý</option></select></label>
 ${
   answers
     ? `<div class="data-search">${choice('age-group', 'Nhóm tuổi người đọc', AGES, about.ageGroup)}${choice('device', 'Thiết bị thu', DEVICES, about.device)}</div>`
     : ''
 }
 ${answers ? '<label class="consent-check"><input type="checkbox" id="to-vnpt"><span>Người tham gia đồng ý cho gửi bản thu tới VNPT Speech to Text để chấm khả năng nghe. Không đánh dấu thì bản thu chỉ nằm trên máy này.</span></label>' : ''}
 <audio id="audition" controls hidden></audio>
 <p class="record-status" role="status"></p>
 <div class="actions"><button class="btn primary" id="listen-line">Ghi âm</button><button class="btn" id="save-line" disabled>Lưu và tiếp tục</button><button class="btn" id="remove-line">Xóa lượt</button></div>
 <button class="link wide" id="withdraw">Rút đồng ý và xóa các lượt trong bộ này của ${speaker}</button>`
    const consent = $('#consent'),
      rec = $('#listen-line'),
      save = $('#save-line'),
      audio = $('#audition')
    const share = $('#to-vnpt')
    consent.value = validated || ''
    for (const [id, key] of [
      ['#age-group', 'ageGroup'],
      ['#device', 'device'],
    ])
      if ($(id)) $(id).onchange = (e) => ((about[key] = e.target.value), update())
    if (share) {
      share.checked = toVnpt
      share.onchange = () => (toVnpt = share.checked)
    }
    const controls = ['#slot', '#line', '#choose-folder', '#consent', '#withdraw', '#remove-line']
    if (answers) controls.push('#age-group', '#device')
    function lock(on) {
      for (const k of controls) $(k).disabled = on
      if (share) share.disabled = on
    }
    function update() {
      const known = !answers || (about.ageGroup && about.device)
      rec.disabled = !directory || !validated || !known || present.has(turn.id)
      save.disabled = !preview || !validated
      $('#remove-line').disabled = !present.has(turn.id)
      $('#withdraw').disabled = !done
    }
    function play(blob) {
      if (objectURL) URL.revokeObjectURL(objectURL)
      objectURL = URL.createObjectURL(blob)
      audio.src = objectURL
      audio.hidden = false
    }
    const safe = (fn) => async () => {
      try {
        await fn()
      } catch (e) {
        if (e.name !== 'AbortError') notify('Chưa hoàn tất thao tác. ' + e.message)
      }
    }
    $('#choose-folder').onclick = safe(async () => {
      if (!window.showDirectoryPicker) throw Error('Dùng Chrome hoặc Edge trên máy tính.')
      await openFolder()
      if (root.isConnected) draw()
    })
    $('#slot').onchange = (e) => {
      speaker = e.target.value
      turnId = ''
      validated = null
      toVnpt = false
      about = { ageGroup: '', device: about.device }
      draw()
    }
    $('#line').onchange = (e) => {
      turnId = e.target.value
      draw()
    }
    consent.onchange = () => {
      validated = consent.value
      update()
    }
    rec.onclick = () => {
      if (recorder) {
        recorder.stop()
        rec.disabled = true
        return
      }
      release()
      audio.pause()
      audio.hidden = true
      lock(true)
      save.disabled = true
      rec.textContent = 'Dừng ghi'
      const finish = () => {
        recorder = null
        lock(false)
        rec.textContent = 'Ghi lại'
        update()
      }
      recorder = recordVoice(
        () => {},
        (m) => {
          finish()
          notify(m)
        },
        notify,
        {
          local: 'yes',
          onWav: (blob) => {
            preview = blob
            play(blob)
            finish()
            notify('Nghe lại trước khi lưu. Tối đa 30 giây mỗi lượt.')
          },
        },
      )
      recorder.start()
    }
    save.onclick = safe(async () => {
      if (!validated || !preview || !directory || present.has(turn.id)) return
      const blob = preview,
        consentMode = validated
      lock(true)
      save.disabled = rec.disabled = true
      try {
        const folder = await directory.getDirectoryHandle(speaker, { create: true })
        const meta = {
          id: turn.id,
          speakerId: speaker,
          dialogueId: turn.dialogueId,
          turn: turn.turn,
          region: turn.region,
          prompt: turn.text,
          consent: consentMode,
          ...(answers
            ? {
                ...(turn.want
                  ? { want: turn.want, prescribed: turn.prescribed, said: turn.said }
                  : { expect: turn.expect }),
                noise: turn.noise,
                distance: turn.distance,
                manner: turn.pace,
                ageGroup: about.ageGroup,
                device: about.device,
                processing: toVnpt ? 'vnpt_stt' : 'local',
              }
            : {}),
          source: 'browser_microphone',
          recordedAt: new Date().toISOString(),
          bytes: blob.size,
        }
        for (const ext of ['.wav', '.json']) {
          try {
            await folder.getFileHandle(turn.id + ext)
          } catch (e) {
            if (e.name === 'NotFoundError') continue
            throw e
          }
          throw Error('Đã có tệp trùng mã. Kiểm tra thư mục trước khi lưu.')
        }
        await write(folder, turn.id + '.wav', blob)
        try {
          await write(folder, turn.id + '.json', JSON.stringify(meta, null, 2))
        } catch (e) {
          await folder.removeEntry(turn.id + '.wav')
          throw e
        }
        present.add(turn.id)
        turnId = ''
        draw()
      } finally {
        if (save.isConnected) {
          lock(false)
          update()
        }
      }
    })
    async function remove(rows) {
      const folder = await directory.getDirectoryHandle(speaker)
      for (const r of rows) {
        for (const ext of ['.wav', '.json']) {
          try {
            await folder.removeEntry(r.id + ext)
          } catch (e) {
            if (e.name !== 'NotFoundError') throw e
          }
        }
        present.delete(r.id)
      }
      draw()
    }
    $('#remove-line').onclick = safe(async () => {
      if (confirm('Xóa bản thu ' + turn.id + ' và thông tin kèm theo?')) await remove([turn])
    })
    $('#withdraw').onclick = safe(async () => {
      if (
        confirm(
          'Xóa toàn bộ bản thu của ' +
            speaker +
            ' trong bộ hiện tại? Nếu người này đã thu ở bộ khác, bạn cần xóa trong bộ đó.',
        )
      ) {
        validated = null
        await remove(items)
      }
    })
    update()
    if (present.has(turn.id))
      safe(async () => {
        const dir = await directory.getDirectoryHandle(speaker)
        const wave = await (await dir.getFileHandle(turn.id + '.wav')).getFile()
        if (audio.isConnected) {
          play(wave)
          notify('Đã lưu. Để thu lại, hãy xóa lượt cũ.')
        }
      })()
  }
  draw()
}
