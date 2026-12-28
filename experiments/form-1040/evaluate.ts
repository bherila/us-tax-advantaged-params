import { type Attachment, lookup } from './catalog.js'

type Status = 'unknown' | 'blank' | 'unsupported' | 'inapplicable'
type Value = number | Status
type Result = [string, string, Value | 'invalid_allocation']

/** A line that was read and is blank adds nothing. Every other status leaves the amount undetermined. */
const amount = (value: Result[2]): number | undefined =>
  typeof value === 'number' ? value : value === 'blank' ? 0 : undefined

/** Supply completed line totals in cents. Return printed occurrences in whole dollars. */
export function evaluate(year: number, revision: string, inputs: Record<string, Value>, attachments: Attachment | readonly Attachment[] = []): Result[] | string {
  const single = (value: Attachment | readonly Attachment[]): value is Attachment => typeof value[0] === 'string'
  if (!Array.isArray(attachments)) return 'unsupported_edition'
  const selected = single(attachments) ? [attachments] : attachments
  const plan = lookup(year, revision, selected)
  if (!plan) return 'unsupported_edition'
  const { rows, order } = plan
  // Load inputs first. The earlier settlement lines depend on printed lines 36 and 38.
  const result: Result[] = rows.map(row => [row.line, row.key, 'unknown'])
  for (const [key, value] of Object.entries(inputs)) {
    const i = rows.findIndex(row => (!row.refs.length || row.op === 'sum_or_supplied') && row.key === key)
    if (i < 0) return 'unexpected_input'
    if (typeof value === 'number') {
      if (!Number.isSafeInteger(value) || Math.abs(value) > 1e12 ||
        (['nonnegative_input', 'sum_or_supplied'].includes(rows[i].op) && value < 0) ||
        (rows[i].op === 'nonpositive_input' && value > 0)) return 'invalid_input'
      result[i][2] = Math.sign(value) * Math.floor((Math.abs(value) + 50) / 100) || 0
    } else if (['unknown', 'blank', 'unsupported', 'inapplicable'].includes(value)) {
      result[i][2] = value
    } else return 'invalid_input'
  }
  for (const i of order) {
    const {op, refs} = rows[i]
    if (op === 'sum_or_supplied' && result[i][2] !== 'unknown') {
      // Keep a supplied total. Its parts must be unknown, so that nothing is counted twice.
      if (refs.some(j => result[j][2] !== 'unknown')) return 'unexpected_input'
      continue
    }
    const args = refs.map(j => amount(result[j][2]))
    if (op === 'copy') {
      result[i][2] = result[refs[0]][2]
    } else if (args.every((v): v is number => typeof v === 'number')) {
      const sum = (a: number, b: number) => a + b
      switch (op) {
        case 'sum':
        case 'sum_or_supplied': result[i][2] = args.reduce(sum); break
        case 'subtract': result[i][2] = args[0] - args[1]; break
        case 'positive_difference':
          result[i][2] = Math.max(0, args.slice(0, -1).reduce(sum) - args[args.length - 1])
          break
        case 'allocated_remainder': {
          const available = Math.max(0, args[0] - args[1])
          result[i][2] = args[2] > available ? 'invalid_allocation' : available - args[2]
        }
      }
    }
  }
  return result
}

// Compare a single observed whole-dollar amount without changing the calculated value.
export function compare(calculated: Result[2], reported: number | 'blank') {
  const dollars = amount(calculated)
  return dollars === undefined ? 'review' : dollars === amount(reported) ? 'match' : 'difference'
}

export interface Observation {
  line: string
  /** Whole dollars, or `blank` for a line that was read and holds no entry. Omit lines that could not be read. */
  dollars: number | 'blank'
  page: number
  confidence: 'high' | 'medium' | 'low'
}

/** Preserve all readings, including conflicting copies, separately from calculated amounts. */
export function reconcile(rows: Result[], readings: Observation[]) {
  return readings.map(reading => {
    const row = rows.find(([line]) => line === reading.line)
    if (!row) return { ...reading, status: 'unmapped' }
    const [, key, calculated] = row
    const conflicting = readings.some(other =>
      rows.some(([line, concept]) => line === other.line && concept === key) &&
      amount(other.dollars) !== amount(reading.dollars))
    const status = conflicting ? 'conflict'
      : reading.confidence === 'low' ? 'review' : compare(calculated, reading.dollars)
    return { ...reading, key, calculated, status }
  })
}
