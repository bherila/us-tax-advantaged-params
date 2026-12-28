import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, resolve, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { generate } from './compiler.mjs'

const root = dirname(fileURLToPath(import.meta.url))
const require = createRequire(import.meta.url)
export const layouts = JSON.parse(readFileSync(join(root, 'pdf-layouts.json')))

function runtime() {
  const dir = mkdtempSync(join(tmpdir(), 'review-1040-'))
  try {
    generate(dir)
    copyFileSync(join(root, 'evaluate.ts'), join(dir, 'evaluate.ts'))
    execFileSync(resolve(root, '../../node_modules/.bin/tsc'), ['--strict', '--skipLibCheck', '--target',
      'es2022', '--module', 'commonjs', '--ignoreConfig', 'catalog.ts', 'evaluate.ts'], { cwd: dir })
    return { ...require(join(dir, 'catalog.js')), ...require(join(dir, 'evaluate.js')) }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

export function extract(path) {
  return JSON.parse(execFileSync('python3', [join(root, 'read_pdf.py'), resolve(path)], {
    maxBuffer: 8 * 1024 * 1024, timeout: 180000, stdio: ['ignore', 'pipe', 'pipe'],
  }))
}

function assess(pages, { lookup, evaluate, reconcile }) {
  const year = pages[0].year
  const forms = [...new Set(pages.map(p => p.form))]
  const attachments = forms.filter(f => f !== '1040').map(f => [f, year, String(year)])
  const plan = lookup(year, String(year), attachments)
  const issues = []
  const printed = new Map()
  for (const form of forms) {
    for (const [i, columns] of layouts[year][form].entries()) {
      const matches = pages.filter(p => p.form === form && p.side === i + 1)
      if (matches.length !== 1) issues.push({ form, side: i + 1, reason: matches.length ? 'duplicate' : 'missing' })
      for (const line of Object.values(columns).flatMap(Object.keys)) {
        const key = form === '1040' ? line : form + ':' + line
        printed.set(key, matches.map(p => ({ page: p.page, dollars: p.values[line] })))
      }
    }
  }
  const empty = !pages.some(p => p.form === '1040' && Object.values(p.values).some(v => typeof v === 'number'))
  if (empty) {
    issues.push({ form: '1040', reason: 'no readable amounts' })
  }
  const inputs = {}
  const readings = []
  const evidence = plan.rows.map(({line, key, op, refs}) => {
    const observations = printed.get(line)
    const single = observations.length === 1 ? observations[0] : null
    const dollars = single?.dollars ?? 'unknown'
    let valid = dollars !== 'unknown'
    if (!refs.length && valid) {
      const cents = dollars === 'blank' ? 'blank' : dollars * 100
      valid = cents === 'blank' || (Number.isSafeInteger(cents) && Math.abs(cents) <= 1e12 &&
        !(op === 'nonnegative_input' && cents < 0) && !(op === 'nonpositive_input' && cents > 0))
      if (valid) inputs[key] = cents
    }
    if (valid) readings.push({ line, dollars, page: single.page, confidence: 'medium' })
    return { line, key, observations, input: !refs.length, valid }
  })
  const computed = evaluate(year, String(year), inputs, attachments)
  if (!Array.isArray(computed)) throw new Error('Invalid PDF inputs')
  const comparisons = new Map(reconcile(computed, readings).map(r => [r.line, r.status]))
  const rows = evidence.map(({line, key, observations, input, valid}, i) => {
    const status = !valid || empty ? 'review' : input ? 'input' : comparisons.get(line)
    return { line, key, observations, calculated: input ? null : computed[i][2], status }
  })
  return { year, forms, pages: pages.map(p => p.page), issues, rows }
}

// Never borrow a schedule or page 2 from another return. A second main page 1
// opens a new instance, including when the two copies look identical.
export function review({ pages, selected, boundaries = [] }, engine = runtime()) {
  const packets = []
  const unassigned = []
  let current
  let boundary = 0
  for (const page of selected) {
    // A damaged first page may still have a recognizable title and some labels.
    while (boundaries[boundary] <= page.page) {
      current = undefined
      boundary++
    }
    if (page.form === '1040' && page.side === 1) {
      current = []
      packets.push(current)
    } else if (!current || current[0].year !== page.year) {
      unassigned.push(page.page)
      continue
    }
    current.push(page)
  }
  const returns = packets.map(packet => assess(packet, engine))
  for (const [i, result] of returns.entries()) {
    const prior = returns.findIndex(r => r.year === result.year)
    if (prior === i) continue
    const values = r => r.rows.map(row => [row.line, row.observations.map(v => v.dollars)])
    const identical = JSON.stringify(values(returns[prior])) === JSON.stringify(values(result))
    result.copy = { comparedWith: prior + 1, status: identical ? 'same readings' : 'different readings' }
  }
  return { pages, ignored: pages - selected.length, unassigned, returns }
}

export function summary(report) {
  return {
    pages: report.pages, ignored: report.ignored, unassigned: report.unassigned.length,
    returns: report.returns.map(r => ({
      year: r.year, pages: r.pages.length, issues: r.issues.length, copy: r.copy?.status,
      ...Object.fromEntries(['input','match','difference','conflict','review'].map(status =>
        [status, r.rows.filter(row => row.status === status).length])),
    })),
  }
}

export function save(path, report, html) {
  const target = resolve(path)
  const repo = realpathSync(resolve(root, '../..'))
  const dir = realpathSync(dirname(target))
  if (dir === repo || dir.startsWith(repo + sep) || !/\.(html|json)$/.test(target)) {
    throw new Error('Choose an external report path')
  }
  writeFileSync(target, target.endsWith('.html') ? html(report) : JSON.stringify(report, null, 2) + '\n',
    { flag: 'wx', mode: 0o600 })
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , pdf, output] = process.argv
  if (!pdf || process.argv.length > 4) {
    console.error('Usage: node review-pdf.mjs INPUT.pdf [NEW-REPORT.html|NEW-REPORT.json]')
    process.exitCode = 1
  } else {
    try {
      const report = review(extract(pdf))
      if (output) save(output, report, (await import('./report.mjs')).html)
      console.log(JSON.stringify(summary(report)))
      if (!report.returns.length) process.exitCode = 2
    } catch {
      // Neither a child process error nor an exception should disclose paths or source text.
      console.error('Review failed. Check the PDF, dependencies and unused output path outside the repository.')
      process.exitCode = 1
    }
  }
}
