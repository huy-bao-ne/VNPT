// Danh bạ 10 Agent theo thứ tự mã, dùng cho bộ điều phối và trang giám sát.
import { context } from './context.js'
import { conversation } from './conversation.js'
import { safety } from './safety.js'
import { summary } from './summary.js'
import { consistency } from './consistency.js'
import { medication } from './medication.js'
import { knowledge } from './knowledge.js'
import { risk } from './risk.js'
import { monitoring } from './monitoring.js'
import { followup } from './followup.js'

export const AGENTS = [
  context,
  conversation,
  safety,
  summary,
  consistency,
  medication,
  knowledge,
  risk,
  monitoring,
  followup,
]
// Phần khai báo cho trang giám sát, không có hàm.
export const describeAgents = () =>
  AGENTS.map(({ run, recover, accept, report, ...declared }) => declared)
