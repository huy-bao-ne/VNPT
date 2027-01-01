// Worker thực thi giao dịch SQLite (chế độ writer gọi store.js, chế độ reader gọi views.js).
import { workerData, parentPort } from 'node:worker_threads'
import { postgres } from './postgres.js'
import { connect, createStore, tick } from './store.js'
import { createViews } from './views.js'
import { analyzeReadings, estimateMedication } from './cusum.js'
import { guardConsole } from './security/log.js'
import { buildSummary, verifySummary } from './summary.js'

guardConsole()
const { path, writer, url } = workerData
const pg = url ? postgres(url, writer) : null
const store = writer ? createStore(path, true, Date.now, pg) : null
const db = store?.db || pg || connect(path)
const ping = () => db.prepare('SELECT 1 AS ok').get().ok
const methods = writer
  ? {
      ...store,
      ping,
      startSession(person, parent, missedId, advice, ring) {
        const call = store.start(person, parent, missedId, advice, ring)
        return { call, person: store.profile(call.person) }
      },
      escalate() {
        tick(db)
      },
      turnContext(id) {
        const call = store.getCall(id)
        return { call, person: store.profile(call.person), asking: store.isAsking(id) }
      },
      context(id) {
        const c = store.getCall(id)
        const caseRow = store.caseOfCall(id)
        const person = store.profile(c.person)
        const series = store.readings(c.person)
        const summary = buildSummary(c, caseRow)
        return {
          call: {
            ...c,
            caseId: caseRow?.id,
            priority: caseRow?.priority,
            summary,
            summaryVerified: verifySummary(c, summary).valid,
          },
          person,
          medication: estimateMedication(person),
          vitals: analyzeReadings(series, store.protocolLimits(person.protocol)),
        }
      },
    }
  : { ...createViews(db), ping }

parentPort.on('message', ({ method, args }) => {
  try {
    store?.trace.take()
    const value = methods[method](...args)
    const steps = store?.trace.take()
    parentPort.postMessage(steps?.length ? { value, steps } : { value })
  } catch (error) {
    if (process.env.NODE_ENV !== 'production' && !error.status) console.error(error.message)
    const status = error.status || ([5, 6].includes(error.errcode) ? 503 : 500)
    parentPort.postMessage({
      error: error.status ? error.message : 'Không thể truy cập dữ liệu. Hãy thử lại.',
      status,
    })
  }
})
parentPort.postMessage({ ready: true })
