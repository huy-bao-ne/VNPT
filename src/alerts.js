import { connect, escalate } from './store.js'
const db = connect(process.argv[2])
process.on('disconnect', () => process.exit())
setInterval(() => escalate(db), 1000)
