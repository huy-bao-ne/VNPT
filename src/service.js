import { serveVoice } from './voice-service.js'
import { work } from './jobs.js'
import { database } from './database.js'
import { fileURLToPath } from 'node:url'
import { mkdirSync } from 'node:fs'
import { guardConsole } from './security/log.js'
guardConsole()
const env = process.env
const folder = fileURLToPath(new URL('../data/', import.meta.url))
mkdirSync(folder, { recursive: true })
if (env.CARELOOP_BLOCK === 'voice') serveVoice(env)
else {
  if (!env.DATABASE_URL) throw Error('Set DATABASE_URL')
  const db = await database(env.CARELOOP_DB || folder + 'demo.sqlite', env.DATABASE_URL)
  if (env.CARELOOP_BLOCK === 'alerts') {
    const poll = async () => {
      try {
        await db.write('escalate', [], true)
      } catch (e) {
        console.error('Alert transaction failed', e.status)
      } finally {
        setTimeout(poll, 1000)
      }
    }
    await poll()
    console.log('Ready: emergency')
  } else if (env.CARELOOP_BLOCK === 'ai' && env.REDIS_URL) await work(env, db)
  else throw Error('Unknown service or missing Redis')
}
