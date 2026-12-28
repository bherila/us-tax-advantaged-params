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
const { zeroInputs, cases } = JSON.parse(readFileSync(join(root, 'vectors.json')))
const requests = cases.map(c => [c.year, c.revision ?? String(c.year), { ...zeroInputs, ...c.inputs }])

// Independent transcription of the expected ordering. Never derive this from the catalog.
const lines = {
  2023: '1z 2b 3b 4b 5b 6b 7 8 9 10 11 12 13 14 15',
  2024: '1z 2b 3b 4b 5b 6b 7 8 9 10 11 12 13 14 15',
  2025: '1z 2b 3b 4b 5b 6b 7a 8 9 10 11a 11b 12e 13a 13b 14 15',
}
function expected(c) {
  assert.ok(c.description && Boolean(c.expect) !== Boolean(c.expectError))
  if (c.expectError) return c.expectError
  const keys = ['wages', 'taxable_interest', 'ordinary_dividends', 'taxable_ira', 'taxable_pensions',
    'taxable_social_security', 'capital_gain_loss', 'additional_income', 'total_income', 'adjustments',
    'adjusted_gross_income', 'deduction', 'qualified_business_income_deduction', 'total_deductions', 'taxable_income']
  if (c.year === 2025) {
    keys.splice(11, 0, 'adjusted_gross_income')
    keys.splice(14, 0, 'additional_deductions')
  }
  assert.equal(keys.length, c.expect.length)
  return lines[c.year].split(' ').map((line, i) => [line, keys[i], c.expect[i]])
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
  rejects(d => d.outputUnit = 'cents', /units/)
  rejects(d => d.editions.push(d.editions[0]), /duplicate edition/)
  rejects(d => d.editions[0].revision = 'draft', /edition/)
  rejects(d => d.common.push(['1z', 'wages']), /duplicate line/)
  rejects(d => d.common.push(['1a', 'wages']), /duplicate concept/)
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
    { line: '16', dollars: 3, page: 2, confidence: 'medium' },
  ]
  const observations = reconcile(rows, readings)
  assert.deepEqual(observations.map(r => r.status), ['conflict', 'conflict', 'review', 'unmapped'])
  assert.deepEqual(observations.map(r => r.dollars), [85,84,25,3])
  assert.deepEqual(rows, golden[2])
  assert.equal(evaluate(2024, '2024', { wages: 1.5 }), 'invalid_input')
  assert.equal(evaluate(2024, '2024', { wages: NaN }), 'invalid_input')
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
