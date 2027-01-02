// Danh bạ Agent theo thứ tự mã: A0 điều phối, mười vai trò chính và hai Agent hỗ trợ (A5, A9).
import { orchestrator } from './resolver.js'
import { emergency } from './emergency.js'
import { verification } from './verification.js'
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
  orchestrator,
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
  emergency,
  verification,
]
// Phần khai báo cho trang giám sát, không có hàm.
export const SUPPORT = ['consistency', 'monitoring']
export const describeAgents = () =>
  AGENTS.map(({ run, recover, accept, report, ...declared }) => ({
    ...declared,
    support: SUPPORT.includes(declared.key),
  }))
