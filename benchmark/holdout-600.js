import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

const here = new URL('../datasets/g30/', import.meta.url)
// Bộ 600 câu khóa: 100 nhóm ý, mỗi nhóm 6 cách nói. Sai mã SHA thì dừng, không chấm.
export function holdout600() {
  const raw = readFileSync(new URL('holdout.jsonl', here))
  const sha = createHash('sha256').update(raw).digest('hex')
  if (sha !== readFileSync(new URL('holdout.sha256', here), 'utf8').trim())
    throw Error('Bộ 600 câu đã bị sửa so với lúc khóa.')
  return raw.toString().trim().split('\n').map((s) => JSON.parse(s))
    .map(({ id, text, expect, region, group }) => ({ set: 'g30', id, question: '', answer: text, intent: expect, region, group })) // prettier-ignore
}
