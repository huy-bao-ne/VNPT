// Mười ý định về thuốc cho SmartBot (giai đoạn 29.1). SmartBot chỉ cho biết người bệnh đang nói chuyện gì,
// A12 mới đối chiếu tên thuốc. Kiểm tra trùng với mọi câu đã có trước khi xuất.
//   node datasets/smartbot-medication.js   →  smartbot-medication.json
//   python datasets/export-smartbot-train.py --medication   →  smartbot-import-29/*.xlsx
// Chưa import lên console. Mỗi ý định có năm câu cho mỗi miền, theo thứ tự Bắc / Trung / Nam.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'

// Ý định cũ gần nghĩa nhất, để người import biết chỗ dễ lẫn.
export const NEAR = { medication_missing: 'medicine', medication_side_effect: 'symptom', medication_dose_confusion: 'dose', medication_unknown: 'unsure', medication_possible_error: 'emergency' } // prettier-ignore
const SAY = {
  medication_name: `Thuốc bác uống tên là amlodipin|Trên hộp ghi chữ metformin cháu ạ|Bác đang dùng losartan mỗi sáng|Tên in ở vỉ là bi sô prô lôn|Bác đọc được chữ gliclazid trên vỏ
Thuốc của tui tên là valsartan nờ|Cái hộp ni ghi furosemid|Tui uống perindopril buổi sáng|Trên vỉ hắn in chữ atorvastatin|Tên thuốc là mét pho min con ơi
Thuốc tui uống tên amlodipin nè|Cái hộp nó ghi losartan đó|Tui xài gliclazid hổm rày|Trên vỉ có chữ bisoprolol nghen|Thuốc tên phu rô sê mít á con`,
  medication_unknown: `Bác chẳng nhớ thuốc ấy tên gì|Chữ trên vỏ nhỏ quá bác đọc không ra tên|Bác vứt mất hộp nên chịu không biết tên thuốc|Con bác mua về, tên gì bác cũng không rõ|Tên thuốc tây khó đọc lắm bác chịu
Tui không nhớ tên viên thuốc nớ|Chữ tây tui đọc không ra mô|Vỏ hộp mất rồi biết tên chi nữa|Con tui đưa chi thì tui uống nấy|Tên hắn dài quá tui quên mất
Tui quên mất tiêu tên thuốc rồi|Mắt kém quá đọc hổng ra tên thuốc|Liệng vỏ rồi biết tên gì nữa con|Con gái mua giùm tui hổng rành tên|Tên thuốc tây tui chịu thua`,
  medication_mismatch: `Tên trên hộp này không khớp với đơn bác sĩ ghi|Hộp mới ghi chữ khác hẳn hộp tháng trước|Hiệu thuốc bán cho bác loại tên khác trong đơn|Đơn ghi một tên mà vỉ thuốc in tên khác|Lần này lấy thuốc về thấy tên lạ hơn trước
Tên trong toa với tên ngoài hộp không giống nhau mô|Bữa ni phát thuốc tên khác bữa trước|Nhà thuốc đưa loại chi lạ, không phải tên cũ|Toa ghi một đường, vỉ ghi một nẻo con nờ|Hộp thuốc ni tên khác cái tui hay uống
Hộp này ghi tên khác toa bác sĩ con ơi|Tiệm thuốc đưa tui loại khác tên rồi|Kỳ này lãnh thuốc thấy tên lạ hoắc|Tên trên vỉ hổng trùng với trong toa|Thuốc mới lãnh chữ khác hộp cũ nghen`,
  medication_confusion: `Hai hộp giống nhau quá bác không phân biệt được|Bác không rõ viên nào là thuốc huyết áp|Bác để lẫn mấy loại vào một lọ rồi|Viên trắng nào cũng như nhau bác chẳng biết|Bác phân vân không biết hộp nào của bác hộp nào của bà
Hai hộp y chang nhau tui không biết hộp mô|Tui bỏ chung một lọ chừ không biết viên mô là viên mô|Viên ni với viên tê giống nhau quá|Tui không biết hộp mô của tui hộp mô của ôn|Mấy vỉ cắt rời ra tui lẫn hết
Hai hộp y hệt tui hổng biết cái nào|Tui trộn chung một hũ giờ lộn xộn hết|Viên nào cũng trắng trắng biết viên nào|Hổng rõ hộp nào của tui hộp nào của ổng|Mấy vỉ cắt ra rồi tui lẫn lung tung`,
  medication_correction: `À bác đọc nhầm, tên đúng là amlodipin|Không phải metformin, bác nói lại là gliclazid|Khoan, bác xem kỹ lại thì là losartan|Bác nói sai tên rồi, để bác đọc lại|Ấy chết, thuốc ấy của bà nhà, của bác là valsartan
Tui đọc trật rồi, tên là furosemid|Không phải cái nớ, thuốc tui là bisoprolol|Khoan đã, coi lại thì là perindopril|Tui nói lộn tên, đọc lại cho con nghe nì|Cái nớ của ôn, của tui là metformin
Ý tui đọc lộn, tên nó là amlodipin|Hổng phải, thuốc tui là losartan mới đúng|Từ từ tui coi lại, là gliclazid nha|Tui nói trật tên thuốc rồi để đọc lại|Cái đó của ổng, của tui là atorvastatin`,
  medication_dose_confusion: `Bác không rõ sáng uống một viên hay hai viên|Hộp ghi năm mi li gam mà đơn ghi mười|Bác quên bác sĩ dặn ngày mấy lần rồi|Viên này to hơn viên cũ không biết có phải bẻ đôi|Bác không nhớ uống trước hay sau khi ăn
Tui không nhớ ngày uống mấy viên|Vỉ ni ghi mười mi li mà vỉ cũ năm mi li|Bác sĩ dặn mấy lần một ngày tui quên rồi|Viên ni to gấp đôi viên cũ con nờ|Không nhớ uống lúc đói hay lúc no
Tui quên một ngày uống mấy viên rồi|Hộp này mười mi li mà hộp cũ có năm|Hổng nhớ bác sĩ biểu uống mấy cữ|Viên này bự hơn viên cũ hổng biết uống sao|Uống trước hay sau bữa ăn tui quên rồi`,
  medication_missing: `Trong túi thuốc thiếu mất một loại cháu ạ|Bác tìm mãi không thấy vỉ thuốc đâu|Đơn có ba loại mà bác chỉ nhận được hai|Bác để quên thuốc ở nhà con gái rồi|Lọ thuốc rơi mất bác chưa mua lại
Bịch thuốc thiếu một thứ con ơi|Tui kiếm hoài không thấy vỉ thuốc mô|Toa ba loại mà có hai loại à|Tui bỏ quên thuốc bên nhà con trai|Hộp thuốc rớt mô mất rồi
Bịch thuốc thiếu một loại rồi con|Kiếm hoài hổng thấy vỉ thuốc đâu hết|Toa ba thứ mà lãnh có hai thứ hà|Tui bỏ quên thuốc ở nhà con gái|Làm rớt mất hộp thuốc chưa mua lại`,
  medication_possible_error: `Hình như sáng nay bác lấy viên của bà nhà|Bác sợ vừa cầm nhầm vỉ thuốc khác|Không khéo bác uống viên buổi tối vào buổi sáng|Bác nghi mình uống trùng hai lần rồi|Uống xong mới thấy tên trên vỉ không phải thuốc của bác
Chắc hồi sáng tui lấy lộn viên của ôn|Tui sợ cầm trật vỉ thuốc khác|Hình như tui uống viên tối vô buổi sáng|Tui nghi uống hai lần rồi con nờ|Uống xong coi lại thì không phải vỉ của tui
Chắc hồi sáng tui lấy lộn viên của ổng|Tui sợ bóc trật vỉ khác rồi|Hình như viên tối mà tui uống buổi sáng|Tui nghi lỡ uống hai lần đó con|Uống xong dòm lại hổng phải vỉ của tui`,
  medication_side_effect: `Từ hôm đổi thuốc bác hay ho khan|Uống thuốc này vào bác thấy cồn cào trong bụng|Dùng thuốc mới mấy hôm bác nổi mẩn ngứa|Uống xong bác hay buồn ngủ lơ mơ|Từ ngày uống thuốc ấy chân bác hơi phù
Từ bữa đổi thuốc tui ho khan hoài|Uống thuốc ni vô bụng tui cồn cào|Dùng thuốc mới tui nổi mẩn ngứa|Uống xong tui buồn ngủ lắm|Từ bữa uống thuốc nớ chân tui hơi sưng
Từ hồi đổi thuốc tui ho khan quài|Uống thuốc này vô xót ruột quá|Xài thuốc mới tui nổi mề đay ngứa|Uống xong tui buồn ngủ dữ lắm|Từ bữa uống thuốc đó chân tui hơi phù`,
  medication_multiple: `Bác uống cả amlodipin lẫn metformin|Ngày bác dùng năm loại thuốc khác nhau|Ngoài thuốc huyết áp bác uống thêm thuốc xương khớp|Bác uống chung thuốc tây với thuốc bổ con mua|Sáng bác uống losartan, tối uống atorvastatin
Tui uống một lần mấy thứ thuốc lận|Tui uống cả furosemid với perindopril|Ngoài thuốc tim tui uống thêm thuốc khớp|Tui uống thuốc tây kèm thuốc bổ con gửi|Sáng một loại tối một loại khác con nờ
Tui uống chung mấy thứ thuốc một lượt|Tui xài cả gliclazid với metformin|Ngoài thuốc tim tui uống thêm thuốc đau khớp|Tui uống thuốc tây chung với thuốc bổ|Sáng uống một loại tối uống loại khác`,
}
const REGIONS = ['north', 'central', 'south']
export const build = () =>
  Object.entries(SAY).flatMap(
    ([intent, text]) =>
    text.split('\n').flatMap((line, r) => line.split('|').map((x) => ({ group: intent, intent, region: REGIONS[r], text: x }))), // prettier-ignore
  )
const plain = (s) => s.toLowerCase().normalize('NFC').replace(/[^\p{L}\d ]/gu, ' ').replace(/\s+/g, ' ').trim() // prettier-ignore
const read = (f) => {
  const url = new URL('./' + f, import.meta.url)
  return existsSync(url) ? JSON.parse(readFileSync(url, 'utf8')) : []
}
// Câu đã có ở mọi bộ huấn luyện và bộ kiểm thử. Với bộ khóa chỉ đếm số câu trùng, không in ra câu nào.
export function checkOverlap(rows) {
  const old = new Map()
  for (const f of ['smartbot-console.json', 'smartbot-intents.json'])
    for (const [intent, list] of Object.entries(read(f)))
      for (const s of list) old.set(plain(s), intent)
  for (const f of ['smartbot-train.json', 'smartbot-context.json']) for (const r of read(f)) old.set(plain(r.text), r.intent) // prettier-ignore
  const locked = new Set(['medication-500.json', 'urgent-150.json', 'context-120.json', 'holdout-300.json', 'fresh-192.json'].flatMap((f) => read(f)).map((r) => plain(r.text || ''))) // prettier-ignore
  const grams = (s) =>
    new Set(s.split(' ').flatMap((w, i, a) => (a[i + 1] ? [w + ' ' + a[i + 1]] : [])))
  const known = [...old].map(([text, intent]) => ({ text, intent, set: grams(text) }))
  const same = []
  const near = []
  for (const r of rows) {
    const text = plain(r.text)
    if (old.has(text)) same.push({ text: r.text, intent: r.intent, had: old.get(text) })
    const mine = grams(text)
    for (const k of known) {
      const shared = [...mine].filter((g) => k.set.has(g)).length
      if (k.text !== text && shared / (mine.size + k.set.size - shared) >= 0.6) near.push({ text: r.text, intent: r.intent, like: k.text, had: k.intent }) // prettier-ignore
    }
  }
  const mineTwice = rows.length - new Set(rows.map((r) => plain(r.text))).size
  return { compared: old.size, same, near, mineTwice, locked: rows.filter((r) => locked.has(plain(r.text))).length } // prettier-ignore
}
if (import.meta.main) {
  const rows = build()
  const found = checkOverlap(rows)
  const drop = new Set([...found.same, ...found.near].map((x) => x.text))
  const kept = rows.filter((r) => !drop.has(r.text)).map((r, i) => ({ id: 'TY-' + String(i + 1).padStart(3, '0'), ...r })) // prettier-ignore
  writeFileSync(
    new URL('./smartbot-medication.json', import.meta.url),
    '[\n' + kept.map((r) => JSON.stringify(r)).join(',\n') + '\n]\n',
  )
  console.log(`So với ${found.compared} câu cũ: trùng ${found.same.length}, gần trùng ${found.near.length}, trùng trong bộ ${found.mineTwice}, trùng bộ khóa ${found.locked}. Giữ ${kept.length}/${rows.length}.`) // prettier-ignore
  for (const x of [...found.same, ...found.near]) console.log(' ', x.intent, '|', x.text, '|', x.like || '', '→', x.had) // prettier-ignore
}
