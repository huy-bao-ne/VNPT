// Bộ luật hiện tại nhìn theo cùng bộ nhãn với mô hình. “Không” sau câu hỏi thuốc nghĩa là chưa uống,
// đúng như cuộc gọi đang xử lý trong src/clinical/answers.js.
import { riskOf, understand } from '../src/quality/grade.js'
import { kindOf } from './questions.js'
import { clean } from './text.js'

export function ruleIntent({ question, answer }) {
  const risk = riskOf(answer)
  const got = understand(answer)
  const kind = kindOf(question)
  const asked = ['medicine', 'callback'].includes(kind)
  if (got === 'deny' && asked && !/hết|khỏi/.test(clean(answer)))
    return { intent: 'not_done', risk }
  if (got === 'not_done' && kind === 'danger') return { intent: 'deny', risk }
  return { intent: got, risk }
}
