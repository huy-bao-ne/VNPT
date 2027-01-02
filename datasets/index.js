import { readFileSync } from 'node:fs'

const load = (name) => JSON.parse(readFileSync(new URL('./' + name, import.meta.url), 'utf8'))

export const SENTENCES_450 = load('sentences-450.json')
export const ROLE_TRAPS_100 = load('role-traps-100.json')
export const PRIVACY_100 = load('privacy-100.json')
export const PILLS_60 = load('pills-60.json')
export const CONVERSATIONS_40 = load('conversations-40.json')
export const VITALS_60DAYS = load('vitals-60days.json')

export const VERIFICATION_30 = load('verification-30.json')
export const EMERGENCIES_50 = load('emergencies-50.json')
export const SUMMARIES_60 = load('summaries-60.json')
export const SPEAKER_PLAN = load('speaker-plan-10.json')
export const VOICE_PLAN = load('voice-plan-200.json')
export const VOICE_300 = load('voice-300.json')
export const VOICE_TEST = load('voice-test-300.json')
export const FIELD_300 = load('field-300.json')
export const VOICE_MEDICINES = load('voice-medicines-150.json')
export const IMPROVE_500 = load('improve-500.json')
export const SHORT_ANSWERS = Object.entries(load('short-answers.json')).flatMap(([expect, list]) =>
  list.map((text, i) => ({ id: expect + '-' + (i + 1), expect, text })),
)
export const PRESCRIPTIONS = load('prescriptions-60.json')
export const VN_DISEASES_VIMEDICAL = load('vn-diseases-vimedical.json')
