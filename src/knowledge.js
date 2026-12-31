import catalog from '../datasets/vn-diseases-vimedical.json' with { type: 'json' }
import facts from '../datasets/medical-evidence.json' with { type: 'json' }
import { normalize, screen } from './dialogue.js'

const clean = (s) =>
  normalize(s)
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
const aliases = {
  I10: ['cao huyet ap', 'huyet ap cao', 'cao mau'],
  'E11.9': ['tieu duong', 'dai thao duong type 2', 'tieu duong tip 2'],
  'R73.0': ['tien dai thao duong'],
  'J44.9': ['copd', 'phoi tac nghen man tinh'],
  'J45.9': ['hen phe quan'],
  'M10.9': ['gut', 'benh gut', 'gout'],
  'K21.9': ['trao nguoc da day'],
  'E78.5': ['mo mau', 'cholesterol cao'],
  'N18.9': ['benh than man', 'suy than man tinh'],
  I64: ['tai bien mach mau nao'],
  'B18.1': ['viem gan b'],
  'E11.4': ['than kinh tieu duong'],
  'E11.5': ['ban chan tieu duong'],
  'K25.9': ['loet da day'],
  N40: ['phi dai tien liet tuyen'],
}
const cards = new Map()
for (const [keys, provider, slug, overview, symptoms] of facts) {
  const url =
    provider === 'WHO'
      ? 'https://www.who.int/news-room/fact-sheets/detail/' + slug
      : provider === 'CDC'
        ? 'https://www.cdc.gov/diabetes/' + slug + '.html'
        : 'https://www.nhs.uk/' +
          (keys === 'headache' ? 'symptoms' : 'conditions') +
          '/' +
          slug +
          '/'
  for (const key of keys.split(' ')) cards.set(key, { provider, url, overview, symptoms })
}
const docs = catalog.map((row) => ({
  ...row,
  keys: [
    clean(row.diseaseVi),
    clean(row.diseaseVi).replace(/^benh /, ''),
    clean(row.icd10),
    ...(aliases[row.icd10] || []),
  ],
}))
// Index adjacent words in the original examples. A symptom match can prompt clarification only.
function pairs(s) {
  const words = clean(s).split(' ')
  return new Set(words.slice(1).map((w, i) => words[i] + ' ' + w))
}
const samples = docs.flatMap((d) => d.sampleSymptoms.map(pairs))
const frequency = new Map()
for (const sample of samples)
  for (const pair of sample) frequency.set(pair, (frequency.get(pair) || 0) + 1)
function resemblesExample(q) {
  const query = pairs(q)
  return samples.some((sample) => {
    let score = 0
    for (const term of query)
      if (sample.has(term)) score += Math.log(samples.length / frequency.get(term))
    return score >= 4
  })
}
export function lookup(text, previous) {
  const q = clean(text)
  const result = (status, answer) => ({ status, answer })
  const risk = screen(text)
  if (risk === 'urgent')
    return result(
      'urgent',
      'Nếu đang cần cấp cứu tại Việt Nam, bác hãy gọi 115 ngay. Trang tra cứu không gọi thay bác.',
    )
  if (
    risk !== 'other' ||
    /\b(thuoc|lieu|vien|mg|ke don|chua benh|dieu tri|chan doan|uong gi|toi co bi|co phai|toi bi benh gi|benh gi vay|mac benh gi|co bi|co mac|co phai la|ngung uong|nen dung|tu mua|chich|chua the nao|nen uong)\b/.test(
      q,
    )
  )
    return result(
      'restricted',
      'Cháu không thể chẩn đoán hay hướng dẫn điều trị qua mục tra cứu. Bác hãy trao đổi với nhân viên y tế.',
    )
  const matches = []
  for (const doc of docs)
    for (const key of doc.keys) {
      const haystack = ' ' + q + ' ',
        needle = ' ' + key + ' '
      for (let pos = haystack.indexOf(needle); pos >= 0; pos = haystack.indexOf(needle, pos + 1))
        matches.push({ doc, pos, end: pos + key.length })
    }
  // A specific name like "tiền tiểu đường" wins over a contained name.
  const hits = matches.filter(
    (a) => !matches.some((b) => b.pos <= a.pos && b.end >= a.end && b.end - b.pos > a.end - a.pos),
  )
  const codes = new Set(hits.map((x) => x.doc.icd10))
  if (codes.size > 1)
    return result('ambiguous', 'Bác muốn tìm hiểu bệnh nào trước ạ? Cháu có thể tra từng bệnh một.')
  const follow =
    /^(?:con )?(?:benh (?:nay|do|ay) )?(?:co )?(?:trieu chung|dau hieu|bieu hien|benh nay|benh do)(?: cua benh nay| thuong gap| gi| nao| thi sao| la gi| ra sao| a)*$/.test(
      q,
    )
  // Ưu tiên đúng tên trong danh mục nếu nhiều mục cùng mã.
  const exact = hits.find(({ doc, pos, end }) => q.slice(pos, end) === clean(doc.diseaseVi))
  const doc = exact?.doc || hits[0]?.doc || (follow && docs.find((d) => d.id === previous))
  const headache = !doc && /\b(dau dau|nhuc dau)\b/.test(q)
  if (doc && /\b(tieu duong|dai thao duong) (?:tuy?p|type|tip) (?:1|mot)\b/.test(q))
    return result('missing', 'Kho hiện chưa có tài liệu riêng về đái tháo đường típ một.')
  if (!doc && !headache)
    return resemblesExample(q)
      ? result(
          'clarify',
          'Chỉ từ triệu chứng, cháu chưa thể xác định bệnh. Bác muốn tìm hiểu tên bệnh nào, hay muốn kể thêm trong cuộc gọi?',
        )
      : result(
          'missing',
          'Cháu chưa có tài liệu phù hợp cho câu này. Bác có thể nhập tên bệnh hoặc mã ICD-10.',
        )
  const code = doc?.icd10 || 'headache'
  const card = cards.get(code)
  if (!card)
    return result(
      'missing',
      'Danh mục có mục này nhưng chưa có nguồn giải thích phù hợp. Bác hãy hỏi nhân viên y tế.',
    )
  const symptoms = /\b(trieu chung|dau hieu|bieu hien)\b/.test(q)
  if (
    /\b(an gi|kieng|nguyen nhan|bao lau|phau thuat|vac xin|tiem phong|chi phi|di truyen|lay khong|phong ngua|lam sao de)\b/.test(
      q,
    )
  )
    return result(
      'missing',
      'Tài liệu hiện có chưa trả lời được câu hỏi cụ thể này. Bác hãy hỏi nhân viên y tế.',
    )
  const topic = doc?.diseaseVi || 'Đau đầu'
  const source = {
    topic,
    provider: card.provider,
    url: card.url,
    ...(doc ? { id: doc.id, code } : {}),
  }
  const passage = symptoms && card.symptoms ? card.symptoms : card.overview
  return {
    status: 'grounded',
    source,
    answer: (symptoms && !card.symptoms ? 'Cháu chỉ có thông tin tổng quan. ' : '') + passage,
  }
}

export function educationalTurn(call, text) {
  const q = clean(text)
  const previous = call.turns.at(-1)?.source?.id
  if (
    !/\b(la gi|tra cuu|tim hieu|giai thich|trieu chung cua|dau hieu cua|co trieu chung gi|co dau hieu gi|co bieu hien gi|bieu hien cua)\b/.test(
      q,
    ) &&
    !previous
  )
    return
  if (
    /\b(toi bi|bac bi|dang bi|dang thay|toi thay|bac thay|co phai|tang lieu|thuoc|dieu tri|dau dau|nhuc dau|chong mat|toi met|bac met|gap dieu duong|goi lai|lich hen)\b/.test(
      q,
    )
  )
    return
  const out = lookup(text, previous)
  if (
    out.status === 'grounded' &&
    !/\b(la gi|tra cuu|tim hieu|giai thich|trieu chung|dau hieu|bieu hien)\b/.test(q)
  )
    return
  if (
    out.status !== 'grounded' &&
    !(out.status === 'ambiguous' || (out.status === 'missing' && /^(tra cuu|tim hieu)/.test(q)))
  )
    return
  return {
    phase: 'ask',
    reply: out.answer + (out.source ? ' Bác còn muốn hỏi gì về bệnh này ạ?' : ''),
    source: out.source,
  }
}

// GenAI chỉ được tạo câu trả lời bằng cách chọn các đoạn có sẵn.
// Dịch vụ chỉ nhận chủ đề và nội dung công khai, không nhận chuỗi người dùng nhập.
export async function generateAnswer(text, generate) {
  const result = lookup(text)
  if (!result.source) return result
  const local = { ...result, mode: 'local' }
  const { topic, code } = result.source
  const card = cards.get(code)
  if (!generate || !card?.symptoms) return local
  const passages = [card.overview, card.symptoms]
  const required = passages.indexOf(result.answer)
  if (required < 0) return local
  try {
    const draft = await generate({
      schemaName: 'medical_evidence',
      schema: {
        type: 'object',
        properties: { order: { type: 'array', items: { type: 'integer', enum: [0, 1] } } },
        required: ['order'],
        additionalProperties: false,
      },
      messages: [
        {
          role: 'system',
          content:
            'Soạn câu trả lời bằng cách chọn thứ tự các đoạn nguồn. Mở đầu bằng đoạn đúng trọng tâm, chỉ thêm đoạn khác nếu cần. Trả JSON order gồm chỉ số đoạn, bắt đầu từ 0.',
        },
        {
          role: 'user',
          content: JSON.stringify({ topic, focus: required ? 'Biểu hiện' : 'Tổng quan', passages }),
        },
      ],
    })
    const ids = draft?.order
    if (
      !Array.isArray(ids) ||
      ids[0] !== required ||
      ids.length > 2 ||
      new Set(ids).size !== ids.length ||
      !ids.every((i) => i === 0 || i === 1)
    )
      return local
    return { ...result, mode: 'vnpt_extract', answer: ids.map((i) => passages[i]).join(' ') }
  } catch {
    return local
  }
}
