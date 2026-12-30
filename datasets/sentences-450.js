import { readFileSync } from 'node:fs'

export const SENTENCES_450 = JSON.parse(
  readFileSync(new URL('./sentences-450.json', import.meta.url), 'utf8'),
)
export const buildEvaluationCorpus = () => SENTENCES_450
