import { isDate } from './rules.ts'

// Override once with REFERENCE_DATE=YYYY-MM-DD.
export const TODAY = process.env.REFERENCE_DATE ?? '2027-01-11'
if (!isDate(TODAY)) throw new Error('REFERENCE_DATE must be a real YYYY-MM-DD date')
