import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { catalog, compile, generate } from './compiler.mjs'

const root = fileURLToPath(new URL('.', import.meta.url))
const require = createRequire(import.meta.url)
const work = mkdtempSync(join(tmpdir(), 'form-pilot-'))
const run = (file, args, input) => execFileSync(file, args, { cwd: work, encoding: 'utf8', input })
const { zeroInputs, splitInputs, cases } = JSON.parse(readFileSync(join(root, 'vectors.json')))
const requests = cases.map(c => [c.year, c.revision ?? String(c.year), { ...zeroInputs, ...(c.year === 2025 ? splitInputs : {}), ...c.inputs }])

// Independent transcription of the expected ordering. Never derive this from the catalog.
const inventory = `
1a wages_w2
1b household_wages
1c tips
1d medicaid_waiver
1e dependent_care
1f adoption_benefits
1g unreported_wages
1h other_earned_income
1i combat_pay
1z wages
2a exempt_interest
2b taxable_interest
3a qualified_dividends
3b ordinary_dividends
4a ira_distributions
4b taxable_ira
5a pensions
5b taxable_pensions
6a social_security
6b taxable_social_security
7|7a capital_gain_loss
8 additional_income
9 total_income
10 adjustments
11|11a adjusted_gross_income
-|11b adjusted_gross_income
12|12e deduction
13|13a qualified_business_income_deduction
-|13b additional_deductions
14 total_deductions
15 taxable_income
16 tax
17 additional_tax
18 tax_before_credits
19 child_and_other_dependent_credit
20 other_nonrefundable_credits
21 nonrefundable_credits
22 tax_after_credits
23 other_taxes
24 total_tax
25a withheld_w2
25b withheld_1099
25c other_withholding
25d total_withheld
26 estimated_payments
27|27a earned_income_credit
28 additional_child_credit
29 opportunity_credit
-|30 refundable_adoption_credit
31 other_payments
32 refundable_credits_and_payments
33 total_payments
34 overpayment
35a refund
36 applied_to_next_year
37 amount_owed
38 estimated_penalty
`.trim().split('\n')

function expected(c) {
  assert.ok(c.description && Boolean(c.expect) !== Boolean(c.expectError))
  if (c.expectError) return c.expectError
  const rows = []
  const unused = new Set(Object.keys(c.expect))
  for (const entry of inventory) {
    const [label, key] = entry.split(' ')
    const [classic, current = classic] = label.split('|')
    const line = c.year === 2025 ? current : classic
    if (line === '-') continue
    unused.delete(line)
    rows.push([line, key, c.expect[line] ?? 0])
  }
  assert.equal(unused.size, 0, 'Unexpected printed line: ' + [...unused])
  return rows
}
const golden = cases.map(expected)
// Compile fixtures into a temporary harness so the native module needs only std.
function checkRust(digest) {
  const value = v => typeof v === 'number' ? `Ok(${v})` : `Err(${JSON.stringify(v)})`
  const tests = requests.map(([year, revision, inputs], i) => {
    const args = Object.entries(inputs).map(([k, v]) => `("${k}",${value(v)})`)
    const expected = golden[i]
    const output = typeof expected === 'string' ? `Err("${expected}")` :
      `Ok(vec![${expected.map(([line, key, v]) => `("${line}","${key}",${value(v)})`)}])`
    return `assert_eq!(evaluate::evaluate(${year}, "${revision}", &[${args}]), ${output}, "vector ${i}");`
  })
  writeFileSync(join(work, 'main.rs'), `mod catalog; mod evaluate;
fn main() { assert_eq!(catalog::DIGEST, "${digest}"); ${tests.join('\n')} }`)
  run('rustc', ['--edition=2021', '-Dwarnings', 'main.rs', '-o', 'check'])
  run(join(work, 'check'), [])
}

function checkValidation() {
  const rejects = (edit, reason) => {
    const data = structuredClone(catalog)
    edit(data)
    assert.throws(() => compile(data), reason)
  }
  rejects(d => d.schemaVersion = 1, /unknown schema/)
  rejects(d => d.nonnegative.push('refund'), /input bound/)
  rejects(d => d.rules.refund = ['allocated_remainder', 'amount_owed', 'estimated_penalty', 'applied_to_next_year'], /cyclic/)
  rejects(d => d.outputUnit = 'cents', /units/)
  rejects(d => d.editions.push(d.editions[0]), /duplicate edition/)
  rejects(d => d.editions[0].revision = 'draft', /edition/)
  rejects(d => d.common.push(['1z', 'wages']), /duplicate line/)
  rejects(d => d.common.push(['1j', 'wages']), /duplicate concept/)
  rejects(d => d.rules.total_income = ['sum', 'wages', 'adjusted_gross_income'], /cyclic/)
  rejects(d => d.rules.total_income = ['sum', 'wages', 'unmapped'], /dependency/)
  rejects(d => d.rules.total_income = ['sum', 'wages', 'wages'], /duplicate operand/)
  rejects(d => d.rules.adjusted_gross_income = ['eval', 'wages', 'deduction'], /operation/)
}

function checkTypescript(digest) {
  const tsc = resolve(root, '../../node_modules/.bin/tsc')
  run(tsc, ['--strict', '--skipLibCheck', '--target', 'es2022', '--module', 'commonjs',
    '--ignoreConfig', 'catalog.ts', 'evaluate.ts'])
  assert.equal(require(join(work, 'catalog.js')).digest, digest)
  const { evaluate, reconcile } = require(join(work, 'evaluate.js'))
  assert.deepEqual(requests.map(request => evaluate(...request)), golden)
  const rows = evaluate(...requests[2])
  const readings = [
    { line: '11a', dollars: 85, page: 1, confidence: 'high' },
    { line: '11b', dollars: 84, page: 2, confidence: 'high' },
    { line: '14', dollars: 25, page: 2, confidence: 'low' },
    { line: '99', dollars: 3, page: 2, confidence: 'medium' },
  ]
  const observations = reconcile(rows, readings)
  assert.deepEqual(observations.map(r => r.status), ['conflict', 'conflict', 'review', 'unmapped'])
  assert.deepEqual(observations.map(r => r.dollars), [85,84,25,3])
  assert.deepEqual(rows, golden[2])
  assert.equal(evaluate(2024, '2024', { wages_w2: 1.5 }), 'invalid_input')
  assert.equal(evaluate(2024, '2024', { wages_w2: NaN }), 'invalid_input')
  // Use the same generated runtime and fixtures, but replace subtraction with addition.
  // The independently derived AGI must still catch this well-formed, shared mistake.
  const wrong = structuredClone(catalog)
  wrong.rules.adjusted_gross_income[0] = 'sum'
  const bad = join(work, 'mutant')
  mkdirSync(bad)
  generate(bad, wrong)
  copyFileSync(join(work, 'evaluate.js'), join(bad, 'evaluate.js'))
  run(tsc, ['--strict', '--skipLibCheck', '--target', 'es2022', '--module', 'commonjs',
    '--ignoreConfig', join(bad, 'catalog.ts')])
  const mutated = require(join(bad, 'evaluate.js')).evaluate(...requests[2])
  assert.equal(mutated.find(([line]) => line === '11a')[2], 155)
  assert.throws(() => assert.deepEqual(mutated, golden[2]), assert.AssertionError)
}

try {
  checkValidation()
  const { digest } = compile(catalog)
  generate(work)
  for (const file of ['evaluate.ts', 'evaluate.rs']) copyFileSync(join(root, file), join(work, file))
  checkTypescript(digest)
  checkRust(digest)
  const output = process.argv[2] ? [resolve(process.argv[2])] : []
  if (output.length) {
    assert.ok(output[0].endsWith('.xlsx') && !existsSync(output[0]), 'Choose a new .xlsx path')
  }
  const php = run('php', [join(root, 'check.php'), work, ...output], JSON.stringify(requests))
  assert.deepEqual(JSON.parse(php), [digest, golden])
  console.log(`PASS: ${cases.length} vectors in TypeScript, PHP and Rust. XLSX round-trip, edits and snapshot passed.`)
} finally {
  rmSync(work, { recursive: true, force: true })
}
