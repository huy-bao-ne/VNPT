// Worker thực thi giao dịch SQLite (chế độ writer gọi store.js, chế độ reader gọi views.js).
import { workerData, parentPort } from 'node:worker_threads'
import { connect, createStore } from './store.js'
import { createViews } from './views.js'
import { analyzeReadings, estimateMedication } from './cusum.js'
import { buildSummary, verifySummary } from './summary.js'

const { path, writer } = workerData
const store = writer ? createStore(path) : null
const db = store?.db || connect(path)
const methods = writer
  ? {
      ...store,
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
            summary,
            summaryVerified: verifySummary(c, summary).valid,
          },
          person,
          medication: estimateMedication(person),
          vitals: analyzeReadings(series),
        }
      },
    }
  : createViews(db)

parentPort.on('message', ({ method, args }) => {
  try {
    parentPort.postMessage({ value: methods[method](...args) })
  } catch (error) {
    const status = error.status || ([5, 6].includes(error.errcode) ? 503 : 500)
    parentPort.postMessage({
      error: error.status ? error.message : 'Không thể truy cập dữ liệu. Hãy thử lại.',
      status,
    })
  }
})
parentPort.postMessage({ ready: true })
