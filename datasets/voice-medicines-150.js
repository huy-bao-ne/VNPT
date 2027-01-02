// Giai đoạn 37: 150 câu có tên thuốc, cần thu bằng giọng người thật. Ba mươi người đọc dùng chung mã với
// bộ 300 câu thực địa, mỗi người đọc thêm 5 câu. Người đọc nhìn tên thuốc và đọc theo cách quen miệng,
// vì vậy tên viết đúng chính tả, không viết sẵn cách đọc.
// want own: đúng thuốc trong đơn. other: thuốc khác tên gần giống, không bao giờ được tự xác minh.
// Khóa trước khi thu. Chưa có bản ghi nào.   node datasets/voice-medicines-150.js
import { writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { NAME_PAIRS } from './lasa-pairs.js'

const FRAMES = {
  north: ['Sáng nay bác uống {x} rồi', 'Hộp này ghi là {x} cháu ạ', 'Bác đang dùng {x}', 'Trên vỉ có chữ {x}', 'Bác vừa uống một viên {x}'], // prettier-ignore
  central: ['Sáng ni tui uống {x} rồi', 'Hộp ni ghi là {x} đó', 'Tui đang dùng {x}', 'Trên vỉ có chữ {x}', 'Tui mới uống một viên {x}'], // prettier-ignore
  south: ['Hồi sáng tui uống {x} rồi nghen', 'Cái hộp này ghi là {x}', 'Tui đang xài {x}', 'Trên vỉ có chữ {x} đó', 'Tui mới uống một viên {x}'], // prettier-ignore
}
const LETTER = { north: 'B', central: 'T', south: 'N' }
const NOISE = ['quiet', 'fan', 'tv']
const DISTANCE = ['near', 'arm', 'far']

// Chỉ lấy cặp khác hoạt chất, có nguồn trong nước hoặc MHRA, tên không kèm số hay dấu lạ để dễ đọc.
const readable = (p) =>
  p.a.active !== p.b.active &&
  p.sources.some((s) => s !== 'fda') &&
  [p.a.name, p.b.name].every((n) => /^[a-z]{4,14}$/i.test(n))
const clean = NAME_PAIRS.filter(readable)
export function buildMedicineRows(pairs = clean) {
  const rows = []
  for (const [r, region] of Object.keys(FRAMES).entries())
    for (let p = 0; p < 10; p++)
      for (let k = 0; k < 5; k++) {
        const i = r * 50 + p * 5 + k
        const pair = pairs[i % pairs.length]
        // Mỗi người ba câu đúng thuốc, hai câu thuốc khác. Đổi bên của cặp để tên nào cũng được đọc.
        const flip = Math.floor(i / pairs.length) % 2
        const [own, other] = (flip ? [pair.b, pair.a] : [pair.a, pair.b]).map((x) => x.name)
        const want = k % 2 ? 'other' : 'own'
        rows.push({
          id: 'TT-' + String(i + 1).padStart(3, '0'),
          speakerId: LETTER[region] + String(p + 1).padStart(2, '0'),
          region,
          prescribed: own,
          said: want === 'own' ? own : other,
          want,
          noise: NOISE[(p + k) % 3],
          distance: DISTANCE[p % 3],
          question: 'Dạ, bác đọc giúp cháu tên thuốc trên hộp ạ.',
          text: FRAMES[region][(k + p) % 5].replace('{x}', want === 'own' ? own : other),
        })
      }
  return rows
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  writeFileSync(
    new URL('./voice-medicines-150.json', import.meta.url),
    JSON.stringify(buildMedicineRows(), null, 2) + '\n',
  )
}
