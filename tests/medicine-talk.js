// Dựng cuộc gọi thật qua kho dữ liệu cho kiểm thử an toàn dùng thuốc.
const ACTIVE = ['ask', 'follow', 'count', 'clarify', 'callback', 'verify']
export function medicineTalk(store, med) {
  const used = new Set()
  return function talk(lines, { med: own = med } = {}) {
    const p = store.db.prepare('SELECT id,year FROM people ORDER BY id').all().find((x) => !used.has(x.id)) // prettier-ignore
    used.add(p.id)
    store.db.prepare('UPDATE people SET med=? WHERE id=?').run(own, p.id)
    store.db.prepare('UPDATE d2_clinical SET med=? WHERE pseudoId=(SELECT pseudoId FROM people WHERE id=?)').run(own, p.id) // prettier-ignore
    let call = store.start(p.id)
    const out = []
    for (const text of [String(p.year), ...lines]) {
      if (!ACTIVE.includes(call.phase)) break
      call = store.respond(call.id, text, call.turns.length)
      const bot = call.turns.at(-1)
      out.push({ say: bot.text, phase: call.phase, caseId: call.caseId, asked: bot.drug?.asked || 0, heard: call.turns.at(-2).text, trace: store.takeTrace?.() }) // prettier-ignore
    }
    return { turns: out.slice(1), call, person: p.id }
  }
}
