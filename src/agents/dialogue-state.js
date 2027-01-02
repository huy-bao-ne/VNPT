// Fold existing turns, no independent state to synchronize or persist.
import { active } from '../clinical/phases.js'
const topic = (t) => t?.plan?.now?.topic || t?.memory?.field || t?.topic || t?.protocol || null
export function dialogueState(call) {
  const turns = call.turns
  const answered = new Map(),
    unresolved = new Set()
  let clarificationCount = 0,
    interruptionCount = 0,
    currentTopic = null,
    previousTopic = null
  const goal = call.parent
    ? 'callback'
    : turns[0]?.advice
      ? 'advice'
      : turns[0]?.callback
        ? 'missed'
        : turns.some((t) => t.plan?.now?.kind === 'symptom')
          ? 'followup'
          : 'routine'
  for (const [i, t] of turns.entries()) {
    if (t.by === 'bot') {
      const next = topic(t)
      if (next && next !== currentTopic) {
        previousTopic = currentTopic
        currentTopic = next
      }
      if (t.check || t.choice || t.probe) clarificationCount++
      continue
    }
    if (t.interrupted) interruptionCount++
    const q = topic(turns[i - 1])
    if (!q || t.verified !== undefined) continue
    if (t.answer === 'redo') {
      answered.delete(q)
      unresolved.add(q)
      continue
    }
    if (
      t.guess ||
      t.interrupted ||
      t.frame?.needsConfirmation ||
      t.frame?.hypothetical ||
      ['pause', 'unsure', 'repeat', 'unclear'].includes(t.answer)
    ) {
      unresolved.add(q)
      continue
    }
    if (
      t.answer &&
      ['confirm', 'deny', 'better', 'same', 'worse'].includes(t.answer) &&
      !turns[i - 1]?.waiting &&
      !turns[i - 1]?.check
    ) {
      answered.set(q, { topic: q, turn: i + 1, answer: t.answer })
      unresolved.delete(q)
    }
  }
  const last = turns.at(-1)
  const pending =
    active.includes(call.phase) && call.phase !== 'verify' && last?.by === 'bot'
      ? last.asked || last.recall || last.text
      : null
  return {
    currentTopic,
    previousTopic,
    pendingQuestion: pending,
    answeredSlots: [...answered.keys()].filter((q) => !unresolved.has(q)),
    unresolvedIssues: [...unresolved],
    clarificationCount,
    interruptionCount,
    lastConfirmedFacts: [...answered.values()].filter((x) => !unresolved.has(x.topic)).slice(-3),
    conversationGoal: goal,
    nextAction:
      call.phase === 'case'
        ? 'handoff'
        : pending
          ? last.waiting
            ? 'wait'
            : 'ask'
          : call.phase === 'verify'
            ? 'verify'
            : 'end',
  }
}
export function pendingPlan(call, state) {
  if (!state?.items?.length) return state
  const done = new Set(dialogueState(call).answeredSlots)
  const unique = new Set()
  const items = state.items.filter((item) => {
    if (item.kind !== 'symptom' || !item.topic || item.topic.startsWith('danger:')) return true
    if (done.has(item.topic) || unique.has(item.topic)) return false
    unique.add(item.topic)
    return true
  })
  return { ...state, items }
}
