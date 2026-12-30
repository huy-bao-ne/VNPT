import { Worker, MessageChannel, receiveMessageOnPort, isMainThread } from 'node:worker_threads'
// Runs only inside a database worker. The HTTP server never waits on Atomics.
export function postgres(url, initialize = false) {
  if (isMainThread) throw Error('Use PostgreSQL from a DB worker')
  const { port1, port2 } = new MessageChannel()
  const flag = new Int32Array(new SharedArrayBuffer(4))
  const worker = new Worker(new URL('./pg-client.js', import.meta.url), {
    workerData: { url, initialize, port: port2, flag },
    transferList: [port2],
    env: {},
  })
  function wait() {
    if (Atomics.wait(flag, 0, 0, 30000) === 'timed-out') {
      worker.terminate()
      throw Error('PostgreSQL worker timeout')
    }
    Atomics.store(flag, 0, 0)
    const { message } = receiveMessageOnPort(port1)
    if (message.error) throw Error(message.error)
    return message
  }
  wait()
  function query(sql, values = []) {
    port1.postMessage({ sql, values })
    return wait()
  }
  return {
    exec(sql) {
      query(sql)
    },
    prepare(sql) {
      return {
        get: (...args) => query(sql, args).rows[0],
        all: (...args) => query(sql, args).rows,
        run: (...args) => {
          const r = query(sql, args)
          return { changes: r.count, lastInsertRowid: r.rows[0]?.id }
        },
      }
    },
    close: () => worker.terminate(),
  }
}
