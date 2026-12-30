import { readFileSync } from 'node:fs'

const load = (name) => JSON.parse(readFileSync(new URL('./' + name, import.meta.url), 'utf8'))

export const SENTENCES_450 = load('sentences-450.json')
export const ROLE_TRAPS_100 = load('role-traps-100.json')
export const PRIVACY_100 = load('privacy-100.json')
export const PILLS_60 = load('pills-60.json')
export const CONVERSATIONS_40 = load('conversations-40.json')
export const VITALS_60DAYS = load('vitals-60days.json')
