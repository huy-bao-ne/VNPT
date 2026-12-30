import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, statSync, writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const folder = fileURLToPath(new URL('../../data/', import.meta.url))
const vault = join(folder, 'vnface.dpapi')
export function faceStorage() {
  try {
    if (!existsSync(vault)) return 'missing'
    const file = statSync(vault)
    return process.platform === 'win32' && file.isFile() && file.size > 0 ? 'stored' : 'unavailable'
  } catch {
    return 'unavailable'
  }
}

// Send the payload over the process pipe, never as a command or environment variable.
function dpapi(input, encrypt) {
  if (process.platform !== 'win32') throw Error('Windows is required')
  const program = join(
    process.env.SystemRoot,
    'System32',
    'WindowsPowerShell',
    'v1.0',
    'powershell.exe',
  )
  const command = [
    "$ErrorActionPreference='Stop'",
    'Add-Type -AssemblyName System.Security',
    '$bytes=[Convert]::FromBase64String([Console]::In.ReadToEnd())',
    '$scope=[Security.Cryptography.DataProtectionScope]::CurrentUser',
    '$out=[Security.Cryptography.ProtectedData]::' +
      (encrypt ? 'Protect' : 'Unprotect') +
      '($bytes,$null,$scope)',
    '[Console]::Out.Write([Convert]::ToBase64String($out))',
  ].join(';')
  const p = spawnSync(program, ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', command], {
    input: input.toString('base64'),
    windowsHide: true,
    timeout: 12000,
    maxBuffer: 65536,
    stdio: ['pipe', 'pipe', 'ignore'],
  })
  if (p.status !== 0 || !p.stdout?.length) throw Error('Windows credential store unavailable')
  return Buffer.from(p.stdout.toString('ascii').trim(), 'base64')
}
export function validPair({ channel, accessToken }) {
  return (
    typeof channel === 'string' &&
    /^[a-zA-Z0-9-]{16,128}$/.test(channel) &&
    typeof accessToken === 'string' &&
    /^[\x21-\x7e]{32,12000}$/.test(accessToken) &&
    !/[<>*•]/.test(accessToken)
  )
}
export function saveFaceCredentials({ channel, accessToken }) {
  if (!validPair({ channel, accessToken })) throw Error('Invalid pair')
  const payload = Buffer.from(JSON.stringify({ service: 'vnFace', channel, accessToken }))
  try {
    const sealed = dpapi(payload, true)
    mkdirSync(folder, { recursive: true })
    writeFileSync(vault, sealed, { flag: 'wx', mode: 0o600 })
  } finally {
    payload.fill(0)
  }
}

// Reserved for a server-side vnFace adapter. Status requests must never decrypt tokens.
export function readFaceCredentials() {
  const payload = dpapi(readFileSync(vault), false)
  try {
    const pair = JSON.parse(payload.toString('utf8'))
    if (pair.service !== 'vnFace' || !validPair(pair)) throw Error()
    return { channel: pair.channel, accessToken: pair.accessToken }
  } catch {
    throw Error('Invalid vnFace credentials')
  } finally {
    payload.fill(0)
  }
}
