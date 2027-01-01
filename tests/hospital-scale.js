import { chromium } from 'playwright-core'
import { readFileSync } from 'node:fs'
import { createStore } from '../src/store.js'
import { createViews } from '../src/views.js'
import assert from 'node:assert/strict'
const browser = await chromium.launch(
  process.env.BROWSER_PATH ? { executablePath: process.env.BROWSER_PATH } : {},
)
try {
  for (const size of [1000, 5000, 10000]) {
    const { db } = createStore(':memory:', false)
    const at = Date.now()
    db.exec('BEGIN')
    const add = db.prepare(
      "INSERT INTO people(id,name,condition,protocol) VALUES(?,?,?,'THA-v2.1')",
    )
    const call = db.prepare("INSERT INTO calls(person,created,phase,turns) VALUES(?,?,?,'[]')")
    for (let i = 1; i <= size; i++) {
      if (i > 60) add.run(i, 'Hồ sơ ' + i, 'Bệnh mẫu ' + (i % 12))
      call.run(i, at - (i % 7) * 86400000, i % 8 ? 'done' : 'pending')
    }
    db.exec('COMMIT')
    const views = createViews(db)
    const query = () => views.state({ page: 'home', dashboard: 'day' }).dashboard
    let t = performance.now()
    const d = query(),
      cold = performance.now() - t
    assert.equal(d.rows.length, size)
    t = performance.now()
    query()
    const warm = performance.now() - t
    const page = await browser.newPage()
    await page.addStyleTag({ path: 'web/hospital.css' })
    await page.addScriptTag({
      content: readFileSync('web/hospital.js', 'utf8').replace('export function', 'function'),
    })
    const render = await page.evaluate((d) => {
      const app = createDashboard({ icon: () => '', esc: String })
      const start = performance.now()
      document.body.innerHTML = app.view(d)
      document.body.getBoundingClientRect()
      return performance.now() - start
    }, d)
    const heap = await (await page.context().newCDPSession(page)).send('Runtime.getHeapUsage')
    console.log({
      size,
      cold,
      warm,
      render,
      rssMiB: process.memoryUsage().rss / 1048576,
      heapMiB: heap.usedSize / 1048576,
    })
    await page.close()
    db.close()
  }
} finally {
  await browser.close()
}
