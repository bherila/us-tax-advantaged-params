import { lookup } from './catalog.js'

type Status = 'unknown' | 'blank' | 'unsupported' | 'inapplicable'
type Value = number | Status
type Result = [string, string, Value]

/** A line that was read and is blank adds nothing. Every other status leaves the amount undetermined. */
const amount = (value: Value): number | undefined =>
  typeof value === 'number' ? value : value === 'blank' ? 0 : undefined

/** Supply completed line totals in cents. Return printed occurrences in whole dollars. */
export function evaluate(year: number, revision: string, inputs: Record<string, Value>): Result[] | string {
  const rows = lookup(year, revision)
  if (!rows) return 'unsupported_edition'
  for (const [key, value] of Object.entries(inputs)) {
    if (!rows.some(row => row.op === 'input' && row.key === key)) return 'unexpected_input'
    if (typeof value === 'number' ? !Number.isSafeInteger(value) || Math.abs(value) > 1e12
      : !['unknown', 'blank', 'unsupported', 'inapplicable'].includes(value)) return 'invalid_input'
  }
  const result: Result[] = []
  for (const {line, key, op, refs} of rows) {
    const args = refs.map(i => amount(result[i][2]))
    let value: Value
    if (op === 'input') {
      const cents = Object.hasOwn(inputs, key) ? inputs[key] : 'unknown'
      value = typeof cents === 'number'
        ? Math.sign(cents) * Math.floor((Math.abs(cents) + 50) / 100) || 0
        : cents
    } else if (op === 'copy') {
      value = result[refs[0]][2]
    } else if (!args.every(v => v !== undefined)) {
      value = 'unknown'
    } else if (op === 'sum') {
      value = args.reduce((a, b) => a + b)
    } else {
      const difference = args[0] - args[1]
      value = op === 'subtract' ? difference : Math.max(0, difference)
    }
    result.push([line, key, value])
  }
  return result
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
      : reading.confidence === 'low' || amount(calculated) === undefined ? 'review'
      : amount(calculated) === amount(reading.dollars) ? 'match' : 'difference'
    return { ...reading, key, calculated, status }
  })
}
