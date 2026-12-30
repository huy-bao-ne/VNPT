// Runs in a short-lived process. Only local training data is used.
import { createWorker } from 'tesseract.js'
import vietnamese from '@tesseract.js-data/vie'

process.once('message', async (pixels) => {
  try {
    const worker = await createWorker('vie', 1, {
      langPath: vietnamese.langPath,
      gzip: true,
      cacheMethod: 'none',
      errorHandler: () => {},
    })
    const { data } = await worker.recognize(Buffer.from(pixels))
    const text = data.text.normalize('NFC').trim()
    const result =
      text.length >= 10 && text.length <= 3000 ? { text, confidence: data.confidence } : null
    process.send(result || { error: true }, () => process.exit(0))
  } catch {
    process.send({ error: true }, () => process.exit(1))
  }
})
process.on('disconnect', () => process.exit())
