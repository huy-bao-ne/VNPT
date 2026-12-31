// Worker thực thi giao dịch SQLite (chế độ writer gọi store.js, chế độ reader gọi views.js).
import { workerData, parentPort } from 'node:worker_threads'
import { postgres } from './postgres.js'
import { connect, createStore, escalate } from './store.js'
import { createViews } from './views.js'
import { analyzeReadings, estimateMedication } from './cusum.js'
import { buildSummary, verifySummary } from './summary.js'

const { path, writer, url } = workerData
const pg = url ? postgres(url, writer) : null
const store = writer ? createStore(path, true, Date.now, pg) : null
const db = store?.db || pg || connect(path)
const methods = writer
  ? {
      ...store,
      startSession(person, parent, missedId, advice) {
        const call = store.start(person, parent, missedId, advice)
        return { call, person: store.profile(call.person) }
      },
      escalate() {
        escalate(db)
      },
      turnContext(id) {
        const call = store.getCall(id)
        return { call, person: store.profile(call.person) }
      },
      context(id) {
        const c = store.getCall(id)
        const caseRow = db.prepare('SELECT * FROM cases WHERE callId=?').get(id)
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
  : createViews(db)

parentPort.on('message', ({ method, args }) => {
  try {
    parentPort.postMessage({ value: methods[method](...args) })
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
