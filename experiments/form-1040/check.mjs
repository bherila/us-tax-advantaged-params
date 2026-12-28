import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { catalog, compile, generate } from './compiler.mjs'
import * as historical from './historical-tests.mjs'
import * as deductions from './schedule-1a-tests.mjs'
import * as taxes from './schedule-2-tests.mjs'
import * as credits from './schedule-3-tests.mjs'

const root = fileURLToPath(new URL('.', import.meta.url))
const require = createRequire(import.meta.url)
const work = mkdtempSync(join(tmpdir(), 'form-pilot-'))
const run = (file, args, input) => execFileSync(file, args, { cwd: work, encoding: 'utf8', input })
const { zeroInputs, cases } = JSON.parse(readFileSync(join(root, 'vectors.json')))

// Independent transcription of each edition's printed lines and what they mean, in form order.
// Never derive this from the catalog.
const wages = `1a wages_w2, 1b household_wages, 1c tips, 1d medicaid_waiver, 1e dependent_care,
  1f adoption_benefits, 1g unreported_wages, 1h other_earned_income, 1i combat_pay, 1z wages`
const income = `2a exempt_interest, 2b taxable_interest, 3a qualified_dividends, 3b ordinary_dividends,
  4a ira_distributions, 4b taxable_ira, 5a pensions, 5b taxable_pensions, 6a social_security, 6b taxable_social_security`
const from2025 = `${wages}, ${income}, 7a capital_gain_loss, 8 additional_income, 9 total_income,
  10 adjustments, 11a adjusted_gross_income, 11b adjusted_gross_income, 12e deduction`
const tax = `16 tax, 17 additional_tax, 18 tax_before_credits, 19 child_and_other_dependent_credit,
  20 other_nonrefundable_credits, 21 nonrefundable_credits, 22 tax_after_credits, 23 other_taxes,
  24 total_tax, 25a withheld_w2, 25b withheld_1099, 25c other_withholding, 25d total_withheld, 26 estimated_payments`
const settlement = `31 other_payments, 32 refundable_credits_and_payments, 33 total_payments, 34 overpayment,
  35a refund, 36 applied_to_next_year, 37 amount_owed, 38 estimated_penalty`
const from2023 = `${wages}, ${income}, 7 capital_gain_loss, 8 additional_income, 9 total_income, 10 adjustments,
  11 adjusted_gross_income, 12 deduction, 13 qualified_business_income_deduction, 14 total_deductions, 15 taxable_income,
  ${tax}, 27 earned_income_credit, 28 additional_child_credit, 29 opportunity_credit, ${settlement}`
const transcribed = {
  2023: from2023,
  2024: from2023,
  2025: `${from2025}, 13a qualified_business_income_deduction, 13b additional_deductions, 14 total_deductions,
    15 taxable_income, ${tax}, 27a earned_income_credit, 28 additional_child_credit, 29 opportunity_credit,
    30 refundable_adoption_credit, ${settlement}`,
  2026: `${from2025}, 12f nonitemizer_charitable_deduction, 13a additional_deductions,
    13b qualified_business_income_deduction, 14 total_deductions, 15 taxable_income,
    ${tax.replace('24 total_tax', '24a total_tax, 24b section_1062_installment, 24c total_tax_and_installment')},
    27a earned_income_credit, 28 additional_child_credit, 29 opportunity_credit, 30 refundable_adoption_credit,
    ${settlement.replace('32 refundable_credits_and_payments', '32a refundable_credits_and_payments, ' +
      '32b federal_public_benefit, 32c allowed_credits_and_payments')}`,
}

function fixtures(vectors, inventory, totals) {
  const requests = []
  const golden = []
  for (const c of vectors) {
    assert.ok(c.description && Boolean(c.expect) !== Boolean(c.expectError))
    const rows = inventory[c.year]?.split(',').map(row => row.trim().split(' ')) ?? []
    const calculated = totals?.[c.year].split(' ')
    const defaults = Object.fromEntries(rows.filter(([line, key]) =>
      calculated ? !calculated.includes(line) : Object.hasOwn(zeroInputs, key))
      .map(([, key]) => [key, calculated ? 0 : zeroInputs[key]]))
    for (const key of c.omit ?? []) delete defaults[key]
    requests.push([c.year, c.revision ?? String(c.year), { ...defaults, ...c.inputs }])
    if (c.expectError) {
      golden.push(c.expectError)
      continue
    }
    const unused = new Set(Object.keys(c.expect))
    golden.push(rows.map(([line, key]) => {
      unused.delete(line)
      return [line, key, c.expect[line] ?? (c.each ?? 0) / 100]
    }))
    assert.equal(unused.size, 0, 'Unexpected printed line: ' + [...unused])
  }
  return { requests, golden }
}
const { requests, golden } = fixtures(cases, transcribed)

// Independent inventory of numbered Schedule 1 amounts. Editions from 2024 include 8v.
const first = `1 taxable_state_refunds, 2a alimony_received, 3 business_income, 4 other_gains,
  5 rental_and_passthrough, 6 farm_income, 7 unemployment, 8a net_operating_loss, 8b gambling,
  8c canceled_debt, 8d foreign_income_exclusion, 8e income_8853, 8f income_8889, 8g alaska_dividends,
  8h jury_pay, 8i awards, 8j hobby_income, 8k stock_options, 8l personal_property_rental, 8m medal_income,
  8n section_951, 8o section_951a, 8p excess_business_loss, 8q able_income, 8r scholarships,
  8s medicaid_exclusion, 8t deferred_compensation, 8u incarceration_wages`
const rest = `8z other_income, 9 total_other_income, 10 additional_income,
  11 educator_expenses, 12 employee_expenses, 13 hsa_deduction, 14 moving_expenses, 15 se_tax_deduction,
  16 self_employed_retirement, 17 self_employed_health, 18 withdrawal_penalty, 19a alimony_paid,
  20 ira_deduction, 21 student_loan_interest, 23 msa_deduction, 24a jury_pay_adjustment,
  24b rental_expenses, 24c medal_exclusion, 24d reforestation, 24e trade_act_repayment, 24f pension_contributions,
  24g chaplain_contributions, 24h discrimination_costs, 24i whistleblower_costs, 24j housing_deduction,
  24k estate_excess_deductions, 24z other_adjustments, 25 total_other_adjustments, 26 adjustments`
const digital = `${first}, 8v digital_assets, ${rest}`
const schedules = { 2023: `${first}, ${rest}`, 2024: digital, 2025: digital, 2026: digital }
const linked = JSON.parse(readFileSync(join(root, 'schedule-vectors.json')))
const suites = {
  schedule_1: { inventory: schedules, totals: ['9', '10', '25', '26'], cases: linked },
  schedule_1a: deductions,
  schedule_2: taxes,
  schedule_3: credits,
}
// Some schedules renumber their calculated lines from one edition to the next.
const totalsOf = (suite, year) => typeof suite.totals === 'function' ? suite.totals(Number(year)) : suite.totals
// These are supplied directly only when the corresponding schedule is absent.
const destinations = {
  schedule_1: ['additional_income', 'adjustments'],
  schedule_1a: ['additional_deductions'],
  schedule_2: ['additional_tax', 'other_taxes'],
  schedule_3: ['other_nonrefundable_credits', 'other_payments'],
}
// With `each`, every line of the schedule holds that many cents unless the example says otherwise.
// An amount on every line shows that no line is missing from a total.
function scheduleRows(form, c, inputs) {
  const { inventory } = suites[form]
  const totals = totalsOf(suites[form], c.year)
  const rows = inventory[c.year].split(',').map(row => row.trim().split(' '))
  for (const key of destinations[form]) delete inputs[key]
  for (const [line, key] of rows) {
    if (!c.missing && !totals.includes(line)) inputs[key] = c.inputs[key] ?? c.each ?? 0
  }
  if (c.expectError) return []
  const schedule = fixtures([{ ...c, expect: c.schedule }], inventory).golden[0]
  return schedule.map(([line, key, v]) => [form + ':' + line, key, c.missing ? 'unknown' : v])
}
for (const [form, suite] of Object.entries(suites)) {
  for (const c of suite.cases) {
    const { requests: [request], golden: [output] } = fixtures([{ ...c, inputs: {}, each: 0 }], transcribed)
    const inputs = request[2]
    const schedule = scheduleRows(form, c, inputs)
    for (const key of c.omit ?? []) delete inputs[key]
    Object.assign(inputs, c.inputs)
    requests.push([...request, c.attachment ?? [form, c.year, String(c.year)]])
    golden.push(c.expectError ?? [...schedule, ...output])
  }
}

// Use the same independently derived parent amounts for every subset. An omitted
// schedule supplies its totals directly. An attached one must reproduce them.
// Each schedule's first example for the year supplies its own printed amounts.
const combinations = [
  {
    year: 2023, description: 'AGI 101. Tax 10+5 less 7 plus 7 gives 15. Payments of 5 leave 10 due.',
    inputs: { wages_w2: 10000, additional_income: 800, adjustments: 700, tax: 1000,
      additional_tax: 500, other_taxes: 700, other_nonrefundable_credits: 700, other_payments: 500 },
    expect: { '1a': 100, '1z': 100, 8: 8, 9: 108, 10: 7, 11: 101, 15: 101, 16: 10, 17: 5,
      18: 15, 20: 7, 21: 7, 22: 8, 23: 7, 24: 15, 31: 5, 32: 5, 33: 5, 37: 10 },
  },
  {
    year: 2024, description: 'AGI -3−2. Tax 10+9 less 6 plus 8 gives 21. Payments of 3 leave 18 due.',
    inputs: { additional_income: -300, adjustments: 200, tax: 1000,
      additional_tax: 900, other_taxes: 800, other_nonrefundable_credits: 600, other_payments: 300 },
    expect: { 8: -3, 9: -3, 10: 2, 11: -5, 16: 10, 17: 9, 18: 19, 20: 6, 21: 6,
      22: 13, 23: 8, 24: 21, 31: 3, 32: 3, 33: 3, 37: 18 },
  },
  {
    year: 2025, description: 'AGI 100+10−5 = 105. Deductions 20+9 leave 76. Tax 10+6−4+4 = 16. Payments 10+8 leave 2 to refund.',
    inputs: { wages_w2: 10000, additional_income: 1000, adjustments: 500, tax: 1000, withheld_w2: 1000,
      deduction: 2000, additional_deductions: 900, additional_tax: 600, other_taxes: 400,
      other_nonrefundable_credits: 400, other_payments: 800 },
    expect: { '1a': 100, '1z': 100, 8: 10, 9: 110, 10: 5, '11a': 105, '11b': 105, '12e': 20,
      '13b': 9, 14: 29, 15: 76, 16: 10, 17: 6, 18: 16, 20: 4, 21: 4, 22: 12, 23: 4,
      24: 16, '25a': 10, '25d': 10, 31: 8, 32: 8, 33: 18, 34: 2, '35a': 2 },
  },
  {
    year: 2026,
    description: 'AGI is 160+24−24 = 160. Deductions of 89 leave 71. Tax is 20+5 less 6 plus 48 = 67, and an installment of 2 makes 69. Payments of 13 leave 56 due.',
    inputs: { wages_w2: 16000, additional_income: 2400, adjustments: 2400, tax: 2000, section_1062_installment: 200,
      additional_deductions: 8900, additional_tax: 500, other_taxes: 4800,
      other_nonrefundable_credits: 600, other_payments: 1300 },
    expect: { '1a': 160, '1z': 160, 8: 24, 9: 184, 10: 24, '11a': 160, '11b': 160,
      '13a': 89, 14: 89, 15: 71, 16: 20, 17: 5, 18: 25, 20: 6, 21: 6, 22: 19, 23: 48,
      '24a': 67, '24b': 2, '24c': 69, 31: 13, '32a': 13, '32c': 13, 33: 13, 37: 56 },
  },
]
const demos = []
for (const example of combinations) {
  const { year } = example
  const forms = Object.keys(suites).filter(form => suites[form].inventory[year])
  for (let mask = 0; mask < 2 ** forms.length; mask++) {
    const { requests: [request], golden: [output] } = fixtures([example], transcribed)
    const selected = forms.filter((_, i) => mask & (1 << i))
    const rows = selected.flatMap(form => {
      const c = suites[form].cases.find(c => c.year === year && c.schedule && !c.missing)
      return scheduleRows(form, c, request[2])
    })
    if (selected.length === forms.length) demos.push(requests.length)
    // Request forms in reverse to check that evaluation and output order are stable.
    requests.push([...request, selected.reverse().map(form => [form, year, String(year)])])
    golden.push([...rows, ...output])
  }
}

for (const selected of [
  [['schedule_1', 2025, '2025'], ['schedule_1', 2025, '2025']],
  [['schedule_1', 2024, '2024'], ['schedule_1a', 2024, '2024']],
  [['schedule_1', 2024, '2024'], ['schedule_3', 2025, '2025']],
  [['schedule_1', 2026, '2026'], ['schedule_1a', 2025, '2025']],
]) {
  requests.push([selected[0][1], selected[0][2], {}, selected])
  golden.push('unsupported_edition')
}

// Printed input lines that can hold a negative amount. Every other input line rejects one.
// Schedule 2 line 17z takes a negative Form 8978 adjustment (2025 instructions, line 17z worksheet).
// Its text moves unchanged to line 13z in 2026.
// Schedule 1 lines 8a, 8d and 8s print parentheses, so they hold a negative amount or nothing.
const signed = {
  form_1040: ['6a', '7', '7a', '8'],
  schedule_1: ['3', '4', '5', '6', '8a', '8d', '8p', '8s', '8z'],
  schedule_1a: ['2a', '2b', '2c', '2d'],
  schedule_2: ['13z', '17z'],
  schedule_3: [],
}
// Attach every form that is needed to reach the line, then supply one negative cent on it alone.
const parentTotals = ['9', '11', '11a', '11b', '14', '15', '18', '21', '22', '24', '24a', '24c', '25d', '32', '32a', '32c', '33', '34', '35a', '37']
const inputLines = [
  ['form_1040', transcribed, () => parentTotals],
  ...Object.entries(suites).map(([form, suite]) => [form, suite.inventory, year => totalsOf(suite, year)]),
]
for (const [form, inventory, totals] of inputLines) {
  for (const [year, lines] of Object.entries(inventory)) {
    for (const [line, key] of lines.split(',').map(row => row.trim().split(' '))) {
      if (totals(year).includes(line) || signed[form].includes(line)) continue
      requests.push([Number(year), year, { [key]: -1 }, form === 'form_1040' ? [] : [[form, Number(year), year]]])
      golden.push('invalid_input')
    }
  }
}

const prior = historical.inventory({ income, tax, settlement, classic: from2023 })
const history = fixtures(historical.cases, prior, historical.totals)
requests.push(...history.requests, [2022, '2022', {}, ['schedule_1', 2022, '2022']])
golden.push(...history.golden, 'unsupported_edition')

// The schedule reports 10 while the return reports 12 for the same concept.
const comparisons = [
  [10, 12, 'difference'], [10, 10, 'match'], ['unknown', 'blank', 'review'],
  ['blank', 0, 'match'], [0, 'blank', 'match'], ['blank', 5, 'difference'],
]
const tsc = resolve(root, '../../node_modules/.bin/tsc')
const tscOptions = ['--strict', '--skipLibCheck', '--target', 'es2022', '--module', 'commonjs', '--ignoreConfig']

// Compile fixtures into a temporary harness so the native module needs only std.
function checkRust(dir, digest, requests, golden) {
  const value = v => typeof v === 'number' ? `Ok(${v})` : `Err(${JSON.stringify(v)})`
  const tests = requests.map(([year, revision, inputs, attachment], i) => {
    const tuple = ([form, y, rev]) => `("${form}", ${y}, "${rev}")`
    const link = !attachment ? 'None' : !attachment.length || Array.isArray(attachment[0])
      ? `[${attachment.map(tuple)}]` : `Some(${tuple(attachment)})`
    const args = Object.entries(inputs).map(([k, v]) => `("${k}",${value(v)})`)
    const expected = golden[i]
    const output = typeof expected === 'string' ? `Err("${expected}")` :
      `Ok(vec![${expected.map(([line, key, v]) => `("${line}","${key}",${value(v)})`)}])`
    return `assert_eq!(evaluate::evaluate(${year}, "${revision}", &[${args}], ${link}), ${output}, "vector ${i}");`
  })
  for (const [a, b, status] of comparisons) {
    tests.push(`assert_eq!(evaluate::compare(${value(a)}, ${value(b)}), "${status}");`)
  }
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
  rejects(d => d.attachments[1].imports[0].from = '9', /invalid transfer/)
  rejects(d => {
    const a = d.attachments[1]
    a.rules.additional_deductions = ['sum', 'senior_deduction', 'schedule_1a_magi']
    d.layouts.split.rules.adjusted_gross_income = ['subtract', 'total_income', 'additional_deductions']
  }, /cyclic form dependency/)
  rejects(d => d.schemaVersion = 5, /unknown schema/)
  rejects(d => d.schemaVersion = 4, /unknown schema/)
  // Without a transfer of its own, 2026 would copy line 38, a threshold, to Form 1040.
  rejects(d => delete d.attachments[1].layouts.itemized_sources.transfers, /invalid transfer/)
  rejects(d => d.schemaVersion = 3, /unknown schema/)
  rejects(d => d.suppliedTotals.push('typo'), /supplied total/)
  rejects(d => d.suppliedTotals.push('tax'), /supplied total/)
  rejects(d => d.suppliedTotals.push('adjusted_gross_income'), /supplied total/)
  rejects(d => d.suppliedTotals.push('total_income'), /supplied total/)
  rejects(d => d.nonnegative = d.nonnegative.filter(key => key !== 'tips'), /supplied total/)
  rejects(d => d.attachments[0].imports = [{ from: '9', to: '1' }], /invalid transfer/)
  rejects(d => d.attachments.push(d.attachments[0]), /duplicate attachment/)
  rejects(d => d.schemaVersion = 2, /unknown schema/)
  rejects(d => d.attachments[0].transfers[0].to = '10', /invalid transfer/)
  rejects(d => d.attachments[0].transfers[0].from = '99', /invalid transfer/)
  rejects(d => d.attachments[0].transfers.pop(), /unlinked concept/)
  rejects(d => d.attachments[0].transfers.push({ from: '10', to: '8' }), /invalid transfer/)
  rejects(d => d.attachments[0].editions[0].revision = 'draft', /edition/)
  rejects(d => d.attachments[0].editions[0].source = d.editions[0].source, /edition/)
  rejects(d => d.attachments[0].nonnegative.push('net_operating_loss'), /input bound/)
  rejects(d => d.schemaVersion = 1, /unknown schema/)
  rejects(d => d.nonnegative.push('refund'), /input bound/)
  rejects(d => d.layouts.classic.lines.push('typo'), /unknown section/)
  rejects(d => d.layouts.split.lines.push('tax'), /duplicate section rule/)
  rejects(d => d.sections.settlement.rules.refund = ['allocated_remainder', 'amount_owed', 'estimated_penalty', 'applied_to_next_year'], /cyclic/)
  rejects(d => d.outputUnit = 'cents', /units/)
  rejects(d => d.historical[0].editions.push({ ...d.editions[0], layout: 'premium' }), /duplicate edition/)
  rejects(d => d.layouts.charitable_deduction.inputs.tax = 'Duplicate', /ambiguous concept/)
  rejects(d => d.layouts.charitable_adjustment.nonnegative.push('tax'), /input bound/)
  rejects(d => d.editions.push(d.editions[0]), /duplicate edition/)
  rejects(d => d.editions[0].revision = 'draft', /edition/)
  rejects(d => d.editions[0].year = '2023', /edition/)
  rejects(d => d.editions = d.editions.filter(e => e.layout !== 'split'), /unused layout/)
  rejects(d => d.layouts.split.lines.push(['1z', 'wages']), /duplicate line/)
  rejects(d => d.layouts.split.lines.push(['1j', 'wages']), /duplicate concept/)
  rejects(d => d.layouts.split.rules.wages_w2 = ['sum', 'deduction', 'adjustments'], /ambiguous concept/)
  rejects(d => d.layouts.split.rules.extra_total = ['sum', 'deduction', 'adjustments'], /missing calculated line/)
  rejects(d => d.rules.total_income = ['sum', 'wages', 'adjusted_gross_income'], /cyclic/)
  rejects(d => d.rules.total_income = ['sum', 'wages', 'unmapped'], /dependency/)
  rejects(d => d.rules.total_income = ['sum', 'wages', 'wages'], /duplicate operand/)
  rejects(d => d.rules.adjusted_gross_income = ['eval', 'wages', 'deduction'], /operation/)
}

function checkTypescript(digest) {
  run(tsc, [...tscOptions, 'catalog.ts', 'evaluate.ts'])
  assert.equal(require(join(work, 'catalog.js')).digest, digest)
  const { evaluate, compare, reconcile } = require(join(work, 'evaluate.js'))
  assert.deepEqual(requests.map(request => evaluate(...request)), golden)
  for (const [a, b, status] of comparisons) assert.equal(compare(a, b), status)
  const both = evaluate(...requests[cases.length + 2])
  const conflict = reconcile(both, [
    { line: 'schedule_1:10', dollars: 10, page: 1, confidence: 'high' },
    { line: '8', dollars: 12, page: 1, confidence: 'high' },
    { line: '10', dollars: 5, page: 1, confidence: 'high' },
  ])
  assert.deepEqual(conflict.map(r => [r.status, r.calculated]), [['conflict', 10], ['conflict', 10], ['match', 5]])
  assert.deepEqual(both, golden[cases.length + 2])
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

// A made-up edition beyond the supported range. The compiler and all evaluators stay unchanged.
// It is not a published form. It moves two deductions to new lines and adds a subtotal of its own.
function checkNewEditions() {
  const data = structuredClone(catalog)
  const { split } = data.layouts
  const at = (layout, line) => layout.lines.findIndex(row => row[0] === line)
  data.layouts.y2027 = {
    rules: {
      deductions_before_qbi: ['sum', 'deduction', 'nonitemizer_charitable_deduction', 'additional_deductions'],
      total_deductions: ['sum', 'deductions_before_qbi', 'qualified_business_income_deduction'],
    },
    lines: [...split.lines.slice(0, at(split, '13a')), ['12f', 'additional_deductions'],
      ['12g', 'nonitemizer_charitable_deduction'], ['12h', 'deductions_before_qbi'],
      ['13', 'qualified_business_income_deduction'],
      ...split.lines.slice(at(split, '14'), at(split, '15') + 1)],
  }
  // Only page 1 and the first lines of page 2 are printed in this example.
  data.layouts.y2027.lines.push(['32', 'refundable_credits_and_payments'])
  data.layouts.y2027.lines.push(...[['27', 'earned_income_credit'], ['28', 'additional_child_credit'],
    ['29', 'opportunity_credit'], ['31', 'other_payments']])
  data.editions.push({ year: 2027, revision: '2027', layout: 'y2027', source: 'https://www.irs.gov/pub/irs-prior/f1040--2027.pdf' })
  const inventory = {
    2027: `${from2025}, 12f additional_deductions, 12g nonitemizer_charitable_deduction, 12h deductions_before_qbi,
      13 qualified_business_income_deduction, 14 total_deductions, 15 taxable_income, 32 refundable_credits_and_payments,
      27 earned_income_credit, 28 additional_child_credit, 29 opportunity_credit, 31 other_payments`,
  }
  const vectors = [
    {
      description: 'Made-up 2027: 120−20 = 100 on both AGI lines. 12h is 30+6+10 = 46, 14 is 46+4 = 50 and 15 is 100−50 = 50.',
      year: 2027,
      inputs: { wages_w2: 12000, adjustments: 2000, deduction: 3000, nonitemizer_charitable_deduction: 1000, additional_deductions: 600, qualified_business_income_deduction: 400 },
      expect: { '1a': 120, '1z': 120, 9: 120, 10: 20, '11a': 100, '11b': 100, '12e': 30,
        '12f': 6, '12g': 10, '12h': 46, 13: 4, 14: 50, 15: 50 },
    },
  ]
  const { requests, golden } = fixtures(vectors, inventory)
  const dir = join(work, 'extended')
  mkdirSync(dir)
  generate(dir, data)
  const { digest } = compile(data)
  for (const file of ['evaluate.js', 'evaluate.rs']) copyFileSync(join(work, file), join(dir, file))
  run(tsc, [...tscOptions, join(dir, 'catalog.ts')])
  const { evaluate } = require(join(dir, 'evaluate.js'))
  assert.deepEqual(requests.map(request => evaluate(...request)), golden)
  checkRust(dir, digest, requests, golden)
  const script = '[, $dir, $root] = $argv; require "$dir/catalog.php"; require "$root/evaluate.php";' +
    'echo json_encode(array_map(fn ($r) => FormPilot\\evaluate(...$r), json_decode(stream_get_contents(STDIN), true)));'
  assert.deepEqual(JSON.parse(run('php', ['-r', script, dir, root], JSON.stringify(requests))), golden)
}

try {
  checkValidation()
  const { digest, editions } = compile(catalog)
  // An edition is supported only once its lines are transcribed above and a vector calculates it.
  assert.deepEqual(editions.map(e => String(e.year)), Object.keys({ ...prior, ...transcribed }))
  for (const { year } of editions) assert.ok([...historical.cases, ...cases].some(c => c.year === year && c.expect), `No vector for ${year}`)
  assert.deepEqual(catalog.attachments.map(a => a.form), Object.keys(suites))
  for (const {form, editions} of catalog.attachments) {
    const suite = suites[form]
    assert.deepEqual(editions.map(e => String(e.year)), Object.keys(suite.inventory))
    for (const {year} of editions) {
      assert.ok(suite.cases.some(c => c.year === year && c.schedule && !c.missing), `No ${form} vector for ${year}`)
    }
  }
  generate(work)
  for (const file of ['evaluate.ts', 'evaluate.rs']) copyFileSync(join(root, file), join(work, file))
  checkTypescript(digest)
  checkRust(work, digest, requests, golden)
  checkNewEditions()
  const output = process.argv[2] ? [resolve(process.argv[2])] : []
  if (output.length) {
    assert.ok(output[0].endsWith('.xlsx') && !existsSync(output[0]), 'Choose a new .xlsx path')
  }
  const sources = Object.fromEntries([...catalog.historical, catalog].flatMap(family =>
    family.editions.map(({year, layout}) => [year, Object.assign({}, family.inputs, family.layouts[layout].inputs,
      ...catalog.attachments.flatMap(a => a.editions.filter(e => e.year === year)
        .map(e => ({...a.inputs, ...a.layouts[e.layout].inputs}))))])))
  const php = run('php', [join(root, 'check.php'), work, ...output], JSON.stringify({ requests, comparisons, demos, sources }))
  assert.deepEqual(JSON.parse(php), [digest, golden])
  console.log(`PASS: ${requests.length} vectors in TypeScript, PHP and Rust. XLSX round-trip, edits and snapshot passed.`)
} finally {
  rmSync(work, { recursive: true, force: true })
}
