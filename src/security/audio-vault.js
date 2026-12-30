import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { mkdirSync, writeFileSync, readFileSync, unlinkSync, existsSync } from 'node:fs'
import { join } from 'node:path'

// D3 & C3 (mô phỏng OpenBao): Mỗi đoạn ghi âm mã hóa AES-256-GCM bằng một khóa 256-bit riêng.
// Khi khóa hết hạn (30 ngày) hoặc bị hủy (crypto-shredding), tệp mã hóa không thể giải mã nữa.

export const DEFAULT_AUDIO_TTL_MS = 30 * 86400 * 1000

// Sinh tệp WAV mono 16 kHz ngắn mô phỏng tín hiệu thoại cho chế độ demo không gắn micro thật.
export function synthesizeDemoWav(text = '', durationMs = 950) {
  const rate = 16000
  const samples = Math.max(3200, Math.floor((rate * durationMs) / 1000))
  const buf = Buffer.alloc(44 + samples * 2)
  buf.write('RIFF', 0)
  buf.writeUInt32LE(36 + samples * 2, 4)
  buf.write('WAVEfmt ', 8)
  buf.writeUInt32LE(16, 16)
  buf.writeUInt16LE(1, 20)
  buf.writeUInt16LE(1, 22)
  buf.writeUInt32LE(rate, 24)
  buf.writeUInt32LE(rate * 2, 28)
  buf.writeUInt16LE(2, 32)
  buf.writeUInt16LE(16, 34)
  buf.write('data', 36)
  buf.writeUInt32LE(samples * 2, 40)

  const seed = [...String(text)].reduce((acc, ch) => (acc * 31 + ch.charCodeAt(0)) % 997, 113)
  const baseFreq = 185 + (seed % 140)
  for (let i = 0; i < samples; i++) {
    const t = i / rate
    const syllable = Math.sin(2 * Math.PI * 3.8 * t) > -0.25 ? 1 : 0.15
    const env = Math.min(1, i / 600) * Math.min(1, (samples - i) / 900) * syllable
    const val =
      0.26 *
      env *
      (0.7 * Math.sin(2 * Math.PI * baseFreq * t) +
        0.3 * Math.sin(2 * Math.PI * baseFreq * 1.5 * t))
    buf.writeInt16LE(Math.round(val * 32767), 44 + i * 2)
  }
  return buf
}

export function createAudioVault(storageDir = null) {
  const memoryBlobs = new Map()
  if (storageDir) mkdirSync(storageDir, { recursive: true })

  function seal(clipId, wavBuffer, now = Date.now(), ttlMs = DEFAULT_AUDIO_TTL_MS) {
    const key = randomBytes(32)
    const iv = randomBytes(12)
    const cipher = createCipheriv('aes-256-gcm', key, iv)
    const encrypted = Buffer.concat([cipher.update(wavBuffer), cipher.final()])
    const tag = cipher.getAuthTag()
    const payload = Buffer.concat([tag, encrypted])

    if (storageDir) {
      writeFileSync(join(storageDir, `${clipId}.enc`), payload)
    } else {
      memoryBlobs.set(clipId, payload)
    }

    return {
      clipId,
      algorithm: 'AES-256-GCM',
      keyHex: key.toString('hex'),
      ivHex: iv.toString('hex'),
      sizeBytes: wavBuffer.length,
      encryptedBytes: payload.length,
      createdAt: now,
      expiresAt: now + ttlMs,
    }
  }

  function unseal(clipId, keyRecord, now = Date.now()) {
    if (!keyRecord || keyRecord.destroyedAt || !keyRecord.keyHex) {
      const err = new Error('Khóa OpenBao (C3) đã hủy — đoạn ghi âm không thể khôi phục.')
      err.status = 410
      throw err
    }
    if (keyRecord.expiresAt <= now) {
      const err = new Error('Đoạn ghi âm đã hết thời hạn lưu trữ theo quy định.')
      err.status = 410
      throw err
    }
    let payload
    if (storageDir) {
      const file = join(storageDir, `${clipId}.enc`)
      if (!existsSync(file)) {
        const err = new Error('Không tìm thấy tệp ghi âm mã hóa trong kho D3.')
        err.status = 404
        throw err
      }
      payload = readFileSync(file)
    } else {
      payload = memoryBlobs.get(clipId)
      if (!payload) {
        const err = new Error('Không tìm thấy tệp ghi âm mã hóa trong kho D3.')
        err.status = 404
        throw err
      }
    }
    const tag = payload.subarray(0, 16)
    const ciphertext = payload.subarray(16)
    const decipher = createDecipheriv(
      'aes-256-gcm',
      Buffer.from(keyRecord.keyHex, 'hex'),
      Buffer.from(keyRecord.ivHex, 'hex'),
    )
    decipher.setAuthTag(tag)
    return Buffer.concat([decipher.update(ciphertext), decipher.final()])
  }

  function removeBlob(clipId) {
    if (storageDir) {
      const file = join(storageDir, `${clipId}.enc`)
      if (existsSync(file))
        try {
          unlinkSync(file)
        } catch {}
    } else {
      memoryBlobs.delete(clipId)
    }
  }

  return { seal, unseal, removeBlob }
}
