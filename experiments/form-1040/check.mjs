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
const tsc = resolve(root, '../../node_modules/.bin/tsc')
const tscOptions = ['--strict', '--skipLibCheck', '--target', 'es2022', '--module', 'commonjs', '--ignoreConfig']

// Compile fixtures into a temporary harness so the native module needs only std.
function checkRust(dir, digest, requests, golden) {
  const value = v => typeof v === 'number' ? `Ok(${v})` : `Err(${JSON.stringify(v)})`
  const tests = requests.map(([year, revision, inputs], i) => {
    const args = Object.entries(inputs).map(([k, v]) => `("${k}",${value(v)})`)
    const expected = golden[i]
    const output = typeof expected === 'string' ? `Err("${expected}")` :
      `Ok(vec![${expected.map(([line, key, v]) => `("${line}","${key}",${value(v)})`)}])`
    return `assert_eq!(evaluate::evaluate(${year}, "${revision}", &[${args}]), ${output}, "vector ${i}");`
  })
  writeFileSync(join(dir, 'main.rs'), `mod catalog; mod evaluate;
fn main() { assert_eq!(catalog::DIGEST, "${digest}"); ${tests.join('\n')} }`)
  run('rustc', ['--edition=2021', '-Dwarnings', join(dir, 'main.rs'), '-o', join(dir, 'check')])
  run(join(dir, 'check'), [])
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
  rejects(d => d.editions[0].year = '2023', /edition/)
  rejects(d => d.editions.pop(), /unused layout/)
  rejects(d => d.layouts.split.lines.push(['1z', 'wages']), /duplicate line/)
  rejects(d => d.layouts.split.lines.push(['1a', 'wages']), /duplicate concept/)
  rejects(d => d.layouts.split.rules.wages = ['sum', 'deduction', 'adjustments'], /ambiguous concept/)
  rejects(d => d.layouts.split.rules.extra_total = ['sum', 'deduction', 'adjustments'], /missing calculated line/)
  rejects(d => d.rules.total_income = ['sum', 'wages', 'adjusted_gross_income'], /cyclic/)
  rejects(d => d.rules.total_income = ['sum', 'wages', 'unmapped'], /dependency/)
  rejects(d => d.rules.total_income = ['sum', 'wages', 'wages'], /duplicate operand/)
  rejects(d => d.rules.adjusted_gross_income = ['eval', 'wages', 'deduction'], /operation/)
}

function checkTypescript(digest) {
  run(tsc, [...tscOptions, 'catalog.ts', 'evaluate.ts'])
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
  // A blank reading is an observation of nothing on the line. It agrees with zero and conflicts with an amount.
  const statuses = (line, dollars, ...rest) => reconcile(golden[5], [{ line, dollars, page: 1, confidence: 'high' }, ...rest]).map(r => r.status)
  assert.equal(cases[5].inputs.taxable_interest, 'blank')
  assert.deepEqual(statuses('2b', 'blank'), ['match'])
  assert.deepEqual(statuses('2b', 0), ['match'])
  assert.deepEqual(statuses('2b', 7), ['difference'])
  assert.deepEqual(statuses('9', 'blank'), ['difference'])
  assert.deepEqual(statuses('11a', 120, { line: '11b', dollars: 'blank', page: 2, confidence: 'high' }), ['conflict', 'conflict'])
  assert.equal(reconcile(golden[5], [{ line: '2b', dollars: 'blank', page: 1, confidence: 'high' }])[0].dollars, 'blank')
  // Use the same generated runtime and fixtures, but replace subtraction with addition.
  // The independently derived AGI must still catch this well-formed, shared mistake.
  const wrong = structuredClone(catalog)
  wrong.rules.adjusted_gross_income[0] = 'sum'
  const bad = join(work, 'mutant')
  mkdirSync(bad)
  generate(bad, wrong)
  copyFileSync(join(work, 'evaluate.js'), join(bad, 'evaluate.js'))
  run(tsc, [...tscOptions, join(bad, 'catalog.ts')])
  const mutated = require(join(bad, 'evaluate.js')).evaluate(...requests[2])
  assert.equal(mutated.find(([line]) => line === '11a')[2], 155)
  assert.throws(() => assert.deepEqual(mutated, golden[2]), assert.AssertionError)
}

// Two editions this pilot does not support, added to a temporary catalog as data only. Neither the
// compiler nor an evaluator changes. Lines and arithmetic come from the published forms:
// https://www.irs.gov/pub/irs-prior/f1040--2021.pdf has its own subtotal, 12c = 12a + 12b, and 14 = 12c + 13.
// https://www.irs.gov/pub/irs-prior/f1040--2026.pdf adds 12f, exchanges 13a and 13b, and 14 = 12e + 12f + 13a + 13b.
function checkNewEditions() {
  const data = structuredClone(catalog)
  const { classic, split } = data.layouts
  const at = (layout, line) => layout.lines.findIndex(row => row[0] === line)
  data.inputs.nonitemizer_charitable_deduction = '1040 line 12b (2021) or 12f (2026)'
  data.layouts.y2021 = {
    rules: {
      deductions_before_qbi: ['sum', 'deduction', 'nonitemizer_charitable_deduction'],
      total_deductions: ['sum', 'deductions_before_qbi', 'qualified_business_income_deduction'],
    },
    lines: [['1', 'wages'], ...classic.lines.slice(1, at(classic, '12')), ['12a', 'deduction'],
      ['12b', 'nonitemizer_charitable_deduction'], ['12c', 'deductions_before_qbi'], ...classic.lines.slice(at(classic, '13'))],
  }
  data.layouts.y2026 = {
    rules: {
      total_deductions: ['sum', 'deduction', 'nonitemizer_charitable_deduction', 'additional_deductions',
        'qualified_business_income_deduction'],
    },
    lines: [...split.lines.slice(0, at(split, '13a')), ['12f', 'nonitemizer_charitable_deduction'],
      ['13a', 'additional_deductions'], ['13b', 'qualified_business_income_deduction'], ...split.lines.slice(at(split, '14'))],
  }
  for (const year of [2021, 2026]) {
    data.editions.push({ year, revision: String(year), layout: 'y' + year, source: `https://www.irs.gov/pub/irs-prior/f1040--${year}.pdf` })
  }
  // 2021: 100−10 = 90. 12c is 40+3 = 43, 14 is 43+5 = 48, 15 is 90−48 = 42.
  // 2026: 120−20 = 100. 14 is 30+10+6+4 = 50, 15 is 100−50 = 50.
  const requests = [
    [2021, '2021', { ...zeroInputs, wages: 10000, adjustments: 1000, deduction: 4000, nonitemizer_charitable_deduction: 300, qualified_business_income_deduction: 500 }],
    [2026, '2026', { ...zeroInputs, wages: 12000, adjustments: 2000, deduction: 3000, nonitemizer_charitable_deduction: 1000, additional_deductions: 600, qualified_business_income_deduction: 400 }],
  ]
  const printed = [
    { 1: 100, 9: 100, 10: 10, 11: 90, '12a': 40, '12b': 3, '12c': 43, 13: 5, 14: 48, 15: 42 },
    { '1z': 120, 9: 120, 10: 20, '11a': 100, '11b': 100, '12e': 30, '12f': 10, '13a': 6, '13b': 4, 14: 50, 15: 50 },
  ]
  const dir = join(work, 'extended')
  mkdirSync(dir)
  generate(dir, data)
  const { digest } = compile(data)
  for (const file of ['evaluate.js', 'evaluate.rs']) copyFileSync(join(work, file), join(dir, file))
  run(tsc, [...tscOptions, join(dir, 'catalog.ts')])
  const { evaluate } = require(join(dir, 'evaluate.js'))
  const results = requests.map(request => evaluate(...request))
  results.forEach((rows, i) => assert.deepEqual(
    Object.fromEntries(rows.filter(([line, , value]) => value !== 0 || line in printed[i]).map(([line, , value]) => [line, value])), printed[i]))
  checkRust(dir, digest, requests, results)
  const script = '[, $dir, $root] = $argv; require "$dir/catalog.php"; require "$root/evaluate.php";' +
    'echo json_encode(array_map(fn ($r) => FormPilot\\evaluate(...$r), json_decode(stream_get_contents(STDIN), true)));'
  assert.deepEqual(JSON.parse(run('php', ['-r', script, dir, root], JSON.stringify(requests))), results)
}

try {
  checkValidation()
  const { digest, editions } = compile(catalog)
  // An edition is supported only once its lines are transcribed here and a vector calculates it.
  assert.deepEqual(editions.map(e => String(e.year)), Object.keys(lines))
  for (const { year } of editions) assert.ok(cases.some(c => c.year === year && c.expect), `No vector for ${year}`)
  generate(work)
  for (const file of ['evaluate.ts', 'evaluate.rs']) copyFileSync(join(root, file), join(work, file))
  checkTypescript(digest)
  checkRust(work, digest, requests, golden)
  checkNewEditions()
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
