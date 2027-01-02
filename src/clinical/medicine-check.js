// Đối chiếu tên thuốc người bệnh nói với đơn và danh mục LASA. Chỉ đọc, không sửa lời, không sửa đơn.
// Năm trạng thái, độc lập với bốn mức nguy cơ của người bệnh:
//   MATCHED             tên nghe được trùng thuốc trong đơn
//   AMBIGUOUS           nghe chưa rõ hoặc nhiều thuốc gần giống: hỏi lại
//   MISMATCH            nghe rõ một thuốc không có trong đơn: chuyển kiểm tra
//   HIGH_RISK_CONFLICT  như trên và hai tên nằm trong danh mục LASA có nguồn: chuyển ưu tiên
//   UNVERIFIED          không có căn cứ để biết là thuốc nào: giữ nguyên lời
import catalogue from '../../datasets/medicines.json' with { type: 'json' }
import spokenForms from '../../datasets/medicine-variants.json' with { type: 'json' }
import heardForms from '../../datasets/medicine-heard-variants.json' with { type: 'json' }
import { LASA_PAIRS, SOURCES } from '../../datasets/lasa-pairs.js'
import { correctionAt, strengthsIn, withoutStrength } from './medicine-context.js'
import {
  amountOf,
  assignDoses,
  takerOf,
  unclearDrugs,
  useOf,
  withoutNumbers,
} from './medicine-entities.js'
import { grams, isSyllable, nameSound, similarity, soundOf } from './medicine-sound.js'

export const STATES = ['MATCHED', 'AMBIGUOUS', 'MISMATCH', 'HIGH_RISK_CONFLICT', 'UNVERIFIED']
// Ngưỡng chọn trên bộ 2.000 câu chỉnh ngưỡng (datasets/medication-dev.js), không chọn trên bộ khóa.
export const LIMITS = { clear: 0.84, margin: 0.06, possible: 0.68, closer: 0.05 }

const SYNONYMS = { glyburide: 'glibenclamid', acetaminophen: 'paracetamol', 'natri valproat': 'valproat', 'acid valproic': 'valproat' } // prettier-ignore
const activeKey = (active) =>
  active
    .split(',')
    .map((x) => nameSound(SYNONYMS[x.trim()] || x.trim()))
    .sort()
    .join('+')

// Danh mục để dò: sổ đăng ký, cộng các tên có trong danh mục LASA mà sổ đăng ký gọn không giữ.
const ENTRIES = new Map()
const byName = new Map()
function enter(name, active, source) {
  const key = nameSound(name)
  if (key.length < 3) return
  const id = key + '|' + activeKey(active)
  if (!ENTRIES.has(id)) ENTRIES.set(id, { name, active, key, same: activeKey(active), source })
  // “Motilium” và “Motilium-M” đọc gần như một, cùng hoạt chất: dùng chung một mục để dò.
  if (!byName.has(name.toLowerCase())) byName.set(name.toLowerCase(), ENTRIES.get(id))
}
for (const d of catalogue.rows) enter(d.name, d.active, 'catalogue')
for (const p of LASA_PAIRS)
  if (p.kind === 'name') for (const x of [p.a, p.b]) enter(x.name, x.active, 'lasa')
const LIST = [...ENTRIES.values()]
const INDEX = new Map()
LIST.forEach((e, i) => {
  for (const g of new Set(grams(e.key))) INDEX.set(g, [...(INDEX.get(g) || []), i])
})
// Từ điển phát âm. Một cách đọc trùng hai thuốc thì giữ cả hai để lộ ra là chưa rõ.
const SPOKEN = new Map()
// heardForms: lời VNPT Speech to Text nghe thật, chỉ giữ cách nghe không gần với thuốc nào khác.
for (const [name, forms] of [
  ...Object.entries(spokenForms.rows),
  ...Object.entries(heardForms.rows),
]) {
  // prettier-ignore
  const e = byName.get(name.toLowerCase())
  if (e)
    for (const form of forms) {
      const key = soundOf(form.split(' '))
      SPOKEN.set(key, new Set([...(SPOKEN.get(key) || []), e]))
    }
}
const LASA = new Map()
const pairKey = (a, b) => [nameSound(a), nameSound(b)].sort().join('|')
for (const p of LASA_PAIRS) if (p.kind === 'name') LASA.set(pairKey(p.a.name, p.b.name), p)
export const lasaOf = (a, b) => LASA.get(pairKey(a, b)) || null
export const catalogueSize = LIST.length

// Máy nghe âm “ba”, “hai” trong tên thuốc thành chữ số (“ri ca 3 lin”): đọc chữ số lẻ thành chữ.
const DIGITS = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín']
const words = (text) =>
  text
    .toLowerCase()
    .normalize('NFC')
    .replace(/(?<!\d)\d(?!\d)/g, (d) => ` ${DIGITS[d]} `)
    .match(/[\p{L}\p{M}]+/gu) || []
// Lời gọi cuối câu hay bị nghe sai (“nè con” thành “mẹ con”, “con nờ” thành “không nợ”). Bỏ ra khi dò.
const TAIL =
  /\s(?:(?:(?:ba )?mẹ|nè|này|ni|trẻ|nhà) con|(?:con|không|công|còn) (?:nờ|nợ|nở))[\s.!?]*$/u
const set = (s) => new Set(s.split(' '))
// Chữ không bao giờ đứng đầu hoặc cuối một tên thuốc.
const EDGE = set(
  'bác cháu tui tôi tao mình mệ ôn ông bà cô chú dì o má ba cậu anh chị em nó hắn họ uống dùng xài hít xịt tiêm chích thuốc viên vỉ hộp vỏ lọ gói ống tên là ghi chữ rồi xong nhé nha nghen ạ á à ơi nờ nì nè đó đấy đây ấy này nớ ni tê kia hà luôn sáng trưa chiều tối nay hôm qua mới vừa vẫn đang đã sẽ chưa không hổng hông nỏ có một hai ba bốn mỗi ngày lần cái của trên dưới trong đều thấy thì mà với và hay hoặc gì chi sau trước khi giờ hồi cho được nữa bị khó đau toa đơn nhà lấy mua đưa còn hết cũng như lại vô vào lúc từ đến tới hằng vậy rứa thôi',
)
// Ba chữ này vừa là từ thường vừa là âm đầu của tên thuốc (“con co”, “ba la vích”, “no vát”).
const MAYBE = set('con ba no mi')
const COMMON = set(
  `${[...EDGE].join(' ')} con ba người cơm ăn cháo nước ngủ khỏe huyết áp đường tiểu tim mạch gan thận dạ dày đầu chân tay ngực bụng lưng mắt miệng bổ ho cảm cúm sốt dị ứng nam bắc lá đông tây màu trắng đỏ vàng xanh hồng tròn dài nhỏ to đắng ngọt khám bệnh viện bác sĩ sỹ y tá dược phòng hẹn tuần tháng năm giờ phút sớm muộn đủ nhiều ít lắm quá hơi rất thôi vậy rứa nghe nói đọc nhìn nhớ quên biết tìm hỏi gọi trả lời đúng sai khác giống nhau cũ mới loại thứ phần miếng ly cốc chén bát đi về ra lên xuống đứng ngồi nằm dậy tập thể dục bộ chợ vườn cây cá thịt rau canh chua chanh mật ong sữa trà bánh xe máy điện thoại ti vi báo đài tiền bạc nhanh chậm nặng nhẹ mệt mỏi tức thở ngất liệt méo ngọng cứng yếu run lạnh nóng mát trời mưa nắng hàng xóm làng thầy lang cửa tiệm hiệu cầm giữ bỏ vứt liệng mất kỳ bữa đợt buổi hằng suốt chắc hình nhầm lộn lẫn kê đổi dặn bảo kêu nhắc giúp giùm hộ xem coi thử để tự nhiên bây tới đến từ theo bằng cùng mấy bao nhiêu tại sao vì nên nếu thế nào đâu răng mô rứa chừ bên một trơn khỏi sang tiêu liền sạch trọn môi nhờ nhân viên cuối gần sắp tiếp đầu giữa vừa kịp trống đám cưới giỗ tiệc bận sợ nãy ở ngõ cồn ruột xót cữ`,
)
const PLAIN = (text) => !/[^\x00-\x7F]/.test(text.normalize('NFC'))
const CUE = set('uống dùng xài là tên ghi thuốc viên với và hít xịt tiêm chữ')

const STRANGE = set('thuốc viên')
// Đồ uống, món ăn và chữ hay đi sau “uống” mà không phải tên thuốc.
const DRINK = set(
  'cà phê trà chè sữa bia rượu sinh tố bột sắn nước canh cháo súp yến sâm gừng dừa chai tách ngụm hớp hụm miếng cữ liều mật đậu vối nhậu',
)
const DAILY = set(
  'chung lời liên tục đầy kèm vài lượng dần trực tiếp dặn định kỳ thường xuyên đàng hoàng cẩn thận xíu tí chút ngoài nguyên phân nửa viên bạn già gia đình bà con mọi người đợi chờ thêm bớt nốt bù lỡ quãng dở chừng ngưng ngừng nghỉ thiếu khá nhắc ngon dễ khó nuốt trôi nghẹn sặc ói nôn buồn hoài miết vầy vầng dạ ừ ờ ừm à hả nhỉ cơ chứ nhưng hổm rày bữa hết ráo sắp cạn tại bởi do lát mô xót ruột cồn cứ yên tâm chỉ lâu dư chục đỡ dễ chịu êm hơn ngon vị hạ vội kém tiến triển',
)
const TAKE = set('uống dùng xài')
// “Uống a phô vát”: sau “uống” là chữ lạ, không phải đồ uống hay lời thường. Trả đoạn nghe được.
// Chỉ xét trong từng vế câu. “Ăn uống kém” không phải uống thuốc.
const strangeIn = (line, asking) =>
  line
    .split(/[,.;:!?…]+/)
    .map((part, i) => strangeAfter(words(part), asking && i === 0))
    .find(Boolean) || ''
function strangeAfter(list, asking) {
  for (let i = 0; i < list.length; i++) {
    const open = TAKE.has(list[i - 1]) || (STRANGE.has(list[i - 1]) && TAKE.has(list[i - 2]))
    if (!open && !(asking && i === 0)) continue
    if (STRANGE.has(list[i]) || (TAKE.has(list[i - 1]) && list[i - 2] === 'ăn')) continue
    const run = []
    for (let j = i; j < list.length && run.length < 6 && !HALT.has(list[j]); j++) run.push(list[j])
    if (!run.length || run.slice(0, 2).some((w) => DRINK.has(w))) continue
    const odd = run.map((w) => !COMMON.has(w) && !EDGE.has(w) && !DAILY.has(w))
    if (odd[0] || odd.slice(0, 5).filter(Boolean).length >= (STRANGE.has(list[i - 1]) ? 1 : 2))
      return run.join(' ')
  }
  return ''
}
// Một vế câu đứng cạnh thuốc đã rõ. sure: nối bằng “với”, “và”. Vế có “uống” hay “nữa” cũng là chỗ của
// một thuốc khác, nên một chữ lạ đã đủ để hỏi. Vế mở đầu bằng việc thường ngày thì cần hai chữ lạ.
function strangeNear(text, sure) {
  const list = words(text)
  const from = list.findIndex((w) => !LEADS.has(w))
  if (from < 0 || list[from - 2] === 'ăn') return ''
  const run = []
  for (let i = from; i < list.length && run.length < 6 && !HALT.has(list[i]); i++) run.push(list[i])
  const drink = (w, i) => DRINK.has(w) && (w !== 'phê' || run[i - 1] === 'cà')
  if (!run.length || run.slice(0, 2).some(drink)) return ''
  const odd = run.slice(0, 5).filter((w) => !COMMON.has(w) && !EDGE.has(w) && !DAILY.has(w))
  const slot = sure || list.some((w) => TAKE.has(w)) || list.at(-1) === 'nữa'
  return odd.length >= (slot && !USUAL.has(run[0]) ? 1 : 2) ? run.join(' ') : ''
}
// Việc thường ngày hay đứng sau “và”, “với”, “rồi”.
const USUAL = set(
  'tập đo đi ăn ngủ nằm nghỉ ngồi thấy theo nghe xem coi cháu con vợ chồng bạn nước cơm được bị hết lúc sau trước huyết kiểm khám gọi nhờ dậy tắm làm về chơi',
)
const LEADS = set('bác tui tôi mệ dì má sáng trưa chiều tối nay uống dùng xài thêm cả một hai ba viên thuốc hộp loại cái có lại tới là') // prettier-ignore
const HALT = set(
  'bác cháu tui tôi mệ sáng trưa chiều tối hôm lúc hồi rồi xong nhé nha nghen ạ trước sau mỗi ngày',
)
// Mọi đoạn từ 1 đến 7 chữ có thể là tên thuốc.
function windows(list, plain, asking) {
  const out = []
  for (let i = 0; i < list.length; i++) {
    // Ngay sau “uống”, “thuốc”, “tên là” thì chữ thường cũng có thể là âm đầu của tên: “ba ri ết”.
    // Bot vừa hỏi tên thuốc thì chữ đầu câu cũng là chỗ của tên: “ni mô đi pin”.
    const slot = (CUE.has(list[i - 1]) || (asking && i === 0)) && !CUE.has(list[i])
    if (EDGE.has(list[i]) && !slot) continue
    // Âm đệm “pờ”, “xờ” không tính là một chữ, nên tên dài vẫn nằm gọn trong 7 chữ.
    let beats = 0
    for (let n = 1; i + n <= list.length; n++) {
      if (!/ờ$/.test(list[i + n - 1])) beats++
      if (beats > 7) break
      const part = list.slice(i, i + n)
      const soft = slot && MAYBE.has(list[i]) && n <= 2
      if (EDGE.has(part[n - 1]) && !(slot && n > 1 && !CUE.has(part[n - 1]))) continue
      if (part.every((w) => COMMON.has(w)) && !soft) continue
      if (part.filter((w) => COMMON.has(w)).length > n / 2 && n > 2 && !slot) continue
      const key = soundOf(part, plain)
      if (key.length >= 4 && key.length <= 22)
        out.push({ from: i, to: i + n, key, soft, sure: slot && !EDGE.has(part[n - 1]) })
    }
  }
  return out
}
function rank(key) {
  const shared = new Map()
  const mine = new Set(grams(key))
  for (const g of mine) for (const i of INDEX.get(g) || []) shared.set(i, (shared.get(i) || 0) + 1)
  const near = [...shared]
    .filter(([i, n]) => {
      const size = LIST[i].key.length
      return size <= key.length * 1.7 && size * 1.7 >= key.length && n * 5 >= Math.min(mine.size, size) // prettier-ignore
    })
    .sort((a, b) => b[1] - a[1])
    .slice(0, 60)
    .map(([i]) => LIST[i])
  const heard = SPOKEN.get(key) || []
  return [...new Set([...near, ...heard])]
    .map((e) => ({
      e,
      score: Math.max(similarity(key, e.key), SPOKEN.get(key)?.has(e) ? 0.96 : 0),
    })) // prettier-ignore
    .sort((a, b) => b.score - a.score)
    .slice(0, 8)
}
// Tên trong câu, mỗi đoạn giữ cách nghe khớp nhất, các đoạn không chồng lên nhau.
function mentions(text, prescribed, asking) {
  const list = words(text)
  const places = []
  let from = 0
  for (const w of list) {
    const at = text.indexOf(w, from)
    places.push(at < 0 ? from : at)
    if (at >= 0) from = at + w.length
  }
  const plain = PLAIN(text)
  const found = []
  for (const w of windows(list, plain, asking)) {
    const ranked = rank(w.key)
    for (const p of prescribed) {
      const score = similarity(w.key, p.key)
      if (!ranked.some((r) => r.e.key === p.key) && score > 0.4) ranked.push({ e: p, score })
    }
    if (!ranked.length) continue
    // Tên ngắn dễ trùng chữ thường nên phải khớp gần như tuyệt đối.
    const strict = w.soft
      ? 0.97
      : Math.max({ 4: 0.93, 5: 0.8 }[w.key.length] ?? 0, w.sure ? 0 : 0.76)
    if (ranked[0].score < Math.max(strict, LIMITS.possible)) continue
    // Tên dài chứa tên ngắn (“levofloxacin”, “floxacin”): ưu tiên đoạn phủ nhiều chữ hơn.
    found.push({ ...w, ranked, best: ranked[0].score + (w.to - w.from) * 0.05 })
  }
  const taken = []
  for (const m of found.sort((a, b) => b.best - a.best))
    if (!taken.some((t) => m.from < t.to && t.from < m.to)) taken.push(m)
  return taken
    .filter((m) => {
      // “Không phải thuốc A, thuốc B cơ”: bỏ tên bị phủ nhận. “A, à hổng phải, B” thì B là tên nói lại.
      const before = text.slice(0, places[m.from])
      return !/(?<!(?:à|ờ|ủa|ý|thôi)[ ,]{1,2})(?<!\p{L})(?:không|hổng|hông|chẳng) phải(?: là)?(?: thuốc| viên)?(?: tên)? $/u.test(before) // prettier-ignore
    })
    .sort((a, b) => a.from - b.from)
    .map((m) => {
      const loose = (w) => w && !COMMON.has(w) && !EDGE.has(w)
      return {
        ...m,
        at: places[m.from],
        end: places[m.to - 1] + list[m.to - 1].length,
        words: list.slice(m.from, m.to).join(' '),
        // Còn chữ lạ dính liền hai bên: mới nghe được một phần của tên.
        cut: loose(list[m.from - 1]) || loose(list[m.to]),
      }
    })
}

const W = (s) => new RegExp(`(?<!\\p{L})(?:${s})(?!\\p{L})`, 'u')
const TOPIC = W('thuốc|viên|vỉ|hộp|vỏ|nhãn|toa|tên|liều')
const FORGOT = W(
  '(?:không|chẳng|chả|hổng|hông|nỏ|quên)(?: \\p{L}+){0,4} tên|quên tên|(?:không|hổng|hông|chẳng)(?: có)? biết (?:là )?(?:uống )?thuốc (?:gì|chi)|(?:không|hổng|hông) đọc (?:được|ra|nổi)',
)
const HERBAL = W('thuốc (?:lá|nam|bắc|đông y|ta)|ông lang|thầy lang|của thầy')
const PARTIAL = W(
  '(?:gì|chi)(?: gì| chi)? (?:đó|đấy|ấy|á|nớ)|gì gì|chi chi|đọc không ra|đọc hổng ra',
)
const DOUBT = W(
  'tên(?: \\p{L}+){0,3} khác|khác tên|(?:hộp|vỏ|vỉ|chữ|tên|thuốc)(?: \\p{L}+){0,4} khác(?: với)? (?:hộp|lần|bữa|hôm|kỳ|cũ|trước|vỉ|trong)|(?:không|hổng|hông) giống (?:tên|vỉ|hộp|trong|nhau|thuốc|toa)|lạ hoắc|chữ lạ|(?:không|hổng|hông) (?:biết|chắc)(?: có)? phải|(?:không|hổng|hông) biết (?:hộp|cái|viên) (?:nào|mô)|(?:không|hổng) phân biệt|(?:nhầm|lộn|sai) (?:tên )?(?:thuốc|hộp|vỉ)|lẫn lộn|đổi (?:vỏ|màu|tên|loại)|(?:đổi|đưa|mua)(?: \\p{L}+){0,4} (?:loại )?khác tên|(?:hộp|vỉ|thuốc)(?: \\p{L}+){0,3} (?:y chang|giống|na ná) nhau|na ná nhau|một đằng(?: \\p{L}+){1,4} một nẻo|có phải thuốc (?:này|ni)',
)
// Chỗ nói tên rõ ràng: “thuốc tên là …”, “hộp ghi …”.
const NAMED = /(?<!\p{L})(?:tên(?: thuốc)?(?: là)?|ghi(?: là| chữ)?)\s+((?:\p{L}+\s*){1,6})/u

const brief = ({ e, score }) => ({ name: e.name, active: e.active, score: Math.round(score * 100) / 100 }) // prettier-ignore
const sameDrug = (a, b) => a.same === b.same

// Thuốc trong đơn. Không có trong danh mục thì vẫn dò theo đúng tên ghi trong đơn.
export function prescribedOf(med) {
  return [med]
    .flat()
    .filter(Boolean)
    .flatMap((x) => String(x).split(/\s*(?:[;+\n]|,(?!\d)|\svà\s)\s*/u))
    .filter((x) => x.trim())
    .map((name) => {
      const clean = name.replace(/\s*\d.*$/, '').trim() // prettier-ignore
      const known = byName.get(clean.toLowerCase()) || byName.get(clean.toLowerCase().split(' ')[0])
      const mg = strengthsIn(name.toLowerCase())[0]?.mg
      return { ...(known || { name: clean, active: clean.toLowerCase(), key: nameSound(clean), same: activeKey(clean.toLowerCase()) }), ...(mg ? { mg } : {}) } // prettier-ignore
    })
}
function judge(mention, prescribed) {
  const [top] = mention.ranked
  const mine = mention.ranked
    .filter((r) => prescribed.some((p) => sameDrug(p, r.e)))
    .sort((a, b) => b.score - a.score)[0]
  const other = mention.ranked.find((r) => !prescribed.some((p) => sameDrug(p, r.e)))
  const names = mention.ranked.filter((r) => r.score >= LIMITS.possible).slice(0, 4).map(brief) // prettier-ignore
  const say = (state, reason, hit) => ({ state, reason, heard: mention.words, suggested: hit ? brief(hit) : null, candidates: names }) // prettier-ignore
  if (mention.cut && top.score < 1) return say('AMBIGUOUS', 'unclear_name', top)
  const ahead = (a, b) => a && a.score >= LIMITS.clear && a.score - (b?.score || 0) >= LIMITS.margin
  // Đúng thuốc trong đơn: phải nghe rõ VÀ cách xa mọi thuốc khác. Có trong đơn không được cộng điểm.
  if (ahead(mine, other)) return say('MATCHED', 'name_in_prescription', mine)
  const rival = mention.ranked.find((r) => !sameDrug(r.e, top.e))
  const clear = top.score >= LIMITS.clear
  if (clear && top !== mine && top.score - (mine?.score || 0) >= LIMITS.closer) {
    const pair = prescribed.map((p) => lasaOf(p.name, top.e.name)).find(Boolean)
    if (pair) return { ...say('HIGH_RISK_CONFLICT', 'lasa_pair', top), lasa: pair.id }
    // Chắc chắn không phải thuốc trong đơn, dù còn phân vân giữa hai thuốc khác.
    if (ahead(top, rival) || (mine?.score || 0) < LIMITS.possible) return say('MISMATCH', 'not_in_prescription', top) // prettier-ignore
  }
  return say('AMBIGUOUS', clear ? 'several_names' : 'unclear_name', top)
}
// Cùng thuốc mà hàm lượng đọc được khác đơn: không xác minh, để đọc lại hộp. Không nói đúng hay sai liều.
function withStrength(result, mg, prescribed) {
  if (result.state !== 'MATCHED') return result
  const wanted = prescribed.filter((p) => p.mg && activeKey(result.suggested.active) === p.same)
  if (!mg || !wanted.length || wanted.some((p) => Math.abs(p.mg - mg) < 1e-6)) return result
  return { ...result, state: 'AMBIGUOUS', reason: 'strength_differs', strength: mg }
}
const PILL = W(
  'viên (?:thuốc )?(?:màu )?(?:trắng|đỏ|vàng|xanh|hồng|tím|nâu|đen|cam)(?: \\p{L}+){0,2}',
)
const usage = (use) => (use ? { taken: false, use } : {})
const WORST = ['HIGH_RISK_CONFLICT', 'MISMATCH', 'AMBIGUOUS', 'UNVERIFIED', 'MATCHED']

// Trả null khi câu không nhắc gì tới tên thuốc. asking: bot vừa hỏi tên thuốc.
export function checkMedicine(text, med, { asking = false } = {}) {
  const spoken = text.toLowerCase().normalize('NFC')
  const doses = strengthsIn(spoken)
  const line = withoutNumbers(withoutStrength(spoken)).replace(TAIL, '')
  const prescribed = prescribedOf(med)
  const nothing = (state, reason, heard = null) => ({ state, reason, heard, suggested: null, candidates: [] }) // prettier-ignore
  // “Hổng uống lộn thuốc đâu” là phủ nhận, không phải phân vân.
  const fine = W('(?:không|hổng|hông|nỏ|chẳng|chưa)(?: \\p{L}+){0,2} (?:nhầm|lộn|lẫn)').test(line)
  const doubts = DOUBT.test(line) && !fine
  const about = asking || doses.length > 0 || TOPIC.test(line) || W('uống|dùng|xài').test(line)
  // “Amlodipin bác sĩ cho ngưng rồi” cũng là chuyện thuốc, nhưng chỉ tính khi nghe ra tên.
  const quits = W('ngừng|ngưng').test(line)
  const found = about || quits ? mentions(line, prescribed, asking) : []
  // Thuốc của người khác không đem so với đơn của người bệnh, nhưng vẫn ghi lại cho người kiểm tra.
  const theirs = found.filter((m) => takerOf(line, m, found))
  const own = found.filter((m) => !theirs.includes(m))
  const fixed = correctionAt(line)
  const last = own.at(-1)
  const mg = assignDoses(spoken, doses, found)
  // Mỗi thuốc là một mục riêng: tên, hàm lượng, số viên, số lần, có uống không, của ai.
  const about1 = (m) => ({ ...(mg.has(m) ? { mg: mg.get(m) } : {}), ...amountOf(spoken, m, found[found.indexOf(m) + 1]), ...usage(useOf(line, m)) }) // prettier-ignore
  const results = own.map((m) => ({ ...withStrength(judge(m, prescribed), mg.get(m), prescribed), at: m.at })) // prettier-ignore
  const corrected = fixed >= 0 && own.length > 1 && last.at > fixed
  // Còn một thuốc chưa rõ tên thì cả câu không được coi là khớp đơn.
  const unclear = own.length ? unclearDrugs(line, found, strangeNear) : []
  const drugs = [
    ...results.map(({ state, reason, heard, suggested }, i) => ({ at: own[i].at, state, reason, heard, name: suggested?.name ?? null, ...about1(own[i]), ...(corrected && own[i].at < fixed ? { fixed: true } : {}) })),
    ...theirs.map((m) => ({ at: m.at, state: 'UNVERIFIED', reason: 'other_person', heard: m.words, name: m.ranked[0].e.name, other: true, ...about1(m) })),
    ...unclear,
  ].sort((a, b) => a.at - b.at).map(({ at, end, ...d }) => d) // prettier-ignore
  const names = drugs
  // Tự sửa lời thì lấy tên nói sau. Sửa về đúng thuốc trong đơn cũng chưa tự xác minh, phải đọc lại hộp.
  if (corrected) results.splice(0, results.length - 1)
  const spare = (reason, heard, at) => ({ state: 'AMBIGUOUS', reason, heard, suggested: null, candidates: [], at }) // prettier-ignore
  results.push(...unclear.map((u) => spare(u.reason, u.heard, u.at)))
  if (own.length && theirs.length) results.push({ ...spare('other_person', theirs.map((m) => m.words).join(', '), theirs[0].at), state: 'UNVERIFIED' }) // prettier-ignore
  results.sort((a, b) => WORST.indexOf(a.state) - WORST.indexOf(b.state))
  let first = results[0]
  if (first) {
    const { at, ...rest } = first
    first = { ...rest, drugs, ...(names.length > 1 ? { names } : {}) }
    if (corrected && first.state === 'MATCHED')
      first = { ...first, state: 'AMBIGUOUS', reason: 'self_corrected' }
  }
  // Nghe được nửa chừng (“am lô gì đó”) thì không coi là rõ tên, dù khớp với đơn.
  const halting = PARTIAL.test(line)
  if (first && (!halting || first.state === 'HIGH_RISK_CONFLICT' || unclear.length)) {
    if (first.state === 'MATCHED' && doubts)
      return { ...first, state: 'AMBIGUOUS', reason: 'patient_doubts' }
    return first
  }
  if (!first && theirs.length)
    return { ...nothing('UNVERIFIED', 'other_person', theirs.map((m) => m.words).join(', ')), drugs } // prettier-ignore
  // “Cái viên màu trắng đó”: chắc là thuốc nhưng chưa biết tên.
  if (!asking && PILL.test(line) && !fine) return nothing('AMBIGUOUS', 'described_pill', line.match(PILL)[0]) // prettier-ignore
  if (!about) return null
  const before = line.match(/(\p{L}+) (?:gì|chi)(?!\p{L})/u)?.[1]
  if (halting && (TOPIC.test(line) || asking || (before && !COMMON.has(before))))
    return { ...nothing('AMBIGUOUS', 'partial_name'), candidates: first?.candidates || [], ...(drugs.length ? { drugs } : {}) } // prettier-ignore
  if (HERBAL.test(line)) return nothing('UNVERIFIED', 'not_registered')
  if (doubts) return nothing('AMBIGUOUS', 'patient_doubts')
  if (FORGOT.test(line) || (asking && W('không|chưa|quên|chịu|hổng|hông|nỏ').test(line)))
    return nothing('UNVERIFIED', 'forgot_name')
  // Nói ra một cái tên mà danh mục không có.
  const list = words(text)
  const named = line.match(NAMED)?.[1].trim().split(/\s+/) || []
  const odd = list.filter((w) => !isSyllable(w) && w.length > 4)
  const open = named.filter((w) => !COMMON.has(w))
  if (odd.length || open.length)
    return nothing('UNVERIFIED', 'not_in_catalogue', (odd.length ? odd : open).join(' '))
  // “Uống viên pha lê”: sau “thuốc”, “viên” là chữ lạ thì nhiều khả năng máy nghe sai tên. Hỏi lại.
  const at = list.findIndex(
    (w, i) => STRANGE.has(list[i - 1]) && !COMMON.has(w) && !EDGE.has(w) && !DAILY.has(w),
  )
  if (at > 0) {
    const end = list.findIndex((w, i) => i > at && EDGE.has(w))
    return nothing('AMBIGUOUS', 'unclear_name', list.slice(at, end < 0 ? undefined : end).join(' '))
  }
  const strange = strangeIn(line, asking)
  if (strange) return nothing('AMBIGUOUS', 'unclear_name', strange)
  return asking ? nothing('UNVERIFIED', 'no_name') : null
}
export const lasaSource = (id) => {
  const pair = LASA_PAIRS.find((p) => p.id === id)
  return pair ? { ...pair, sources: pair.sources.map((s) => SOURCES[s]) } : null
}
