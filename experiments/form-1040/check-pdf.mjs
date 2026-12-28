import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { extract, review, save, summary } from './review-pdf.mjs'
import { html } from './report.mjs'

const dir = mkdtempSync(join(tmpdir(), 'synthetic-pdf-'))
const row = (result, line) => result.rows.find(r => r.line === line)
try {
  execFileSync(process.env.PDF_TEST_PYTHON || 'python3',
    [fileURLToPath(new URL('./pdf_fixtures.py', import.meta.url)), dir])
  const data = extract(join(dir, 'mixed.pdf'))
  const report = review(data)
  assert.equal(report.pages, 32)
  assert.equal(report.ignored, 9)
  assert.deepEqual(report.unassigned, [3, 23, 28])
  assert.equal(report.returns.length, 6)
  const [first, same, changed, partial, duplicate, edges] = report.returns
  assert.deepEqual(first.pages, [4, 6, 8, 9])
  assert.equal(same.copy.status, 'same readings')
  assert.equal(changed.copy.status, 'different readings')
  assert.deepEqual(row(first, '1a').observations, [{page: 4, dollars: 1200}])
  assert.equal(row(first, '1a').status, 'input')
  assert.equal(row(first, '1b').observations[0].dollars, 'blank')
  assert.equal(row(first, '10').observations[0].dollars, 0)
  assert.equal(row(first, '7a').observations[0].dollars, -10)
  assert.equal(row(first, 'schedule_1:8a').observations[0].dollars, -2)
  // Schedule 1 transfers 10 - 2. Wages of 1200 less a loss of 10 plus 8 give AGI of 1198.
  assert.equal(row(first, '8').calculated, 8)
  assert.equal(row(first, '11a').calculated, 1198)
  assert.equal(row(first, '11a').status, 'conflict')
  assert.equal(row(first, '11b').status, 'conflict')
  assert.equal(row(first, '15').calculated, 998)
  assert.equal(row(first, '15').status, 'difference')
  assert.equal(row(changed, '1z').status, 'difference')
  assert.deepEqual(partial.issues, [{form: '1040', side: 2, reason: 'missing'}])
  for (const line of ['1a', '1b', '1c', '1d', '1e']) {
    assert.equal(row(partial, line).observations[0].dollars, 'unknown')
    assert.equal(row(partial, line).status, 'review')
  }
  assert.equal(row(partial, '1f').status, 'input')
  assert.equal(row(partial, '1z').calculated, 'unknown')
  assert.equal(row(partial, '11b').status, 'review')
  assert.equal(duplicate.issues[0].reason, 'duplicate')
  assert.equal(row(duplicate, '16').observations.length, 2)
  assert.equal(row(duplicate, '16').status, 'review')
  for (const line of ['1a', '1c', '1d', '1e', 'schedule_1:8a']) {
    assert.equal(row(edges, line).observations[0].dollars, 'unknown', line)
    assert.equal(row(edges, line).status, 'review')
  }
  for (const line of ['1z', 'schedule_1:9', '8', '9']) {
    assert.equal(row(edges, line).calculated, 'unknown', line)
    assert.equal(row(edges, line).status, 'review')
  }
  for (const line of ['1b', 'schedule_1:8b', 'schedule_1:8d']) {
    assert.equal(row(edges, line).observations[0].dollars, 'blank', line)
    assert.equal(row(edges, line).status, 'input')
  }
  assert.equal(row(edges, '1f').observations[0].dollars, 0)
  assert.doesNotMatch(JSON.stringify(summary(report)), /1200|1198/)
  assert.doesNotMatch(JSON.stringify(report), /METADATA-CANARY|999999|State Individual|Voucher/)
  const path = join(dir, 'example.html')
  save(path, report, html)
  assert.equal(statSync(path).mode & 0o777, 0o600)
  assert.throws(() => save(path, report, html), /EEXIST/)
  assert.throws(() => save(fileURLToPath(new URL('./unsafe.html', import.meta.url)), report, html), /external/)
  const preview = readFileSync(path, 'utf8')
  assert.match(preview, /\$1,198/)
  assert.doesNotMatch(preview, /<script|https?:|METADATA-CANARY|999,999/)
  const translated = extract(join(dir, 'translated.pdf'))
  assert.deepEqual(translated.selected.map(p => p.page), [2, 3])
  for (const {values} of translated.selected) {
    assert.equal(values['1a'], 1200)
    assert.equal(values['1b'], 'blank')
    assert.equal(values['7a'], -10)
  }
  const blank = review(extract(join(dir, 'templates.pdf')))
  assert.equal(blank.ignored, 0)
  assert.equal(blank.pages, 34)
  assert.deepEqual(blank.returns.map(r => [r.year, r.rows.length]), [[2023, 180], [2024, 189], [2025, 236], [2026, 265]])
  for (const packet of blank.returns) {
    assert.ok(packet.rows.every(r => r.observations.length === 1 && r.observations[0].dollars === 'blank'))
    assert.ok(packet.rows.every(r => r.status === 'review'))
    assert.ok(packet.issues.some(i => i.reason === 'no readable amounts'))
  }
  execFileSync(process.env.PDF_TEST_PYTHON || 'python3',
    ['-B', fileURLToPath(new URL('./historical_fixtures.py', import.meta.url)), dir])
  const history = review(extract(join(dir, 'historical.pdf')))
  assert.equal(history.pages, 26)
  assert.equal(history.ignored, 0)
  assert.deepEqual(history.unassigned, [])
  assert.deepEqual(history.returns.map(r => r.year), Array.from({length: 13}, (_, i) => 2010 + i))
  for (const packet of history.returns) {
    assert.deepEqual(packet.forms, ['1040'])
    assert.equal(packet.pages.length, 2)
    assert.ok(packet.rows.every(r => r.observations.length === 1 && r.observations[0].dollars === 'blank'))
    assert.ok(packet.rows.every(r => r.status === 'review'))
  }
  // A combined sheet contributes one physical page, even with a separate
  // second side in the packet. Two sets of amounts must remain ambiguous.
  const blank2018 = history.returns.find(r => r.year === 2018)
  const values = Object.fromEntries(blank2018.rows.map(r => [r.line, 'blank']))
  values['1'] = 100
  const both = { year: 2018, form: '1040', side: 1, page: 1, values }
  const extra = { ...both, page: 2, side: 2 }
  const [repeated] = review({ pages: 2, selected: [both, extra] }).returns
  assert.deepEqual(repeated.pages, [1, 2])
  assert.deepEqual(repeated.issues, [{form: '1040', side: 2, reason: 'duplicate'}])
  assert.equal(row(repeated, '1').status, 'review')
  assert.deepEqual(row(repeated, '1').observations.map(o => o.page), [1, 2])
  execFileSync(process.env.PDF_TEST_PYTHON || 'python3',
    ['-B', fileURLToPath(new URL('./combined_2018_fixtures.py', import.meta.url)), dir])
  const combined = review(extract(join(dir, 'combined-2018.pdf')))
  assert.equal(combined.ignored, 1)
  assert.deepEqual(combined.returns.map(r => r.pages), [[1], [2], [4], [5], [6, 7]])
  const [single] = combined.returns
  assert.deepEqual(single.issues, [])
  assert.deepEqual(row(single, '1').observations, [{page: 1, dollars: 100}])
  assert.equal(row(single, '10').observations[0].dollars, 50)
  for (const incomplete of combined.returns.slice(1, 4)) {
    assert.ok(incomplete.issues.some(issue => issue.side === 2 && issue.reason === 'missing'))
    assert.ok(incomplete.rows.every(r => !r.observations.length))
  }
  execFileSync(process.env.PDF_TEST_PYTHON || 'python3',
    ['-B', fileURLToPath(new URL('./whole_dollar_fixtures.py', import.meta.url)), dir])
  const [whole, divided] = review(extract(join(dir, 'whole-dollar.pdf'))).returns
  assert.deepEqual(row(whole, '7').observations, [{page: 1, dollars: 1234}])
  assert.equal(row(whole, '8a').observations[0].dollars, 8)
  assert.equal(row(whole, '12').observations[0].dollars, -3456)
  assert.equal(row(whole, '22').calculated, 'unknown')
  assert.equal(row(divided, '7').status, 'review')
  assert.equal(row(divided, '10').observations[0].dollars, 123)
  assert.equal(row(divided, '11').status, 'review')
  execFileSync(process.env.PDF_TEST_PYTHON || 'python3',
    ['-B', fileURLToPath(new URL('./alternate_2021_fixtures.py', import.meta.url)), dir])
  const alternate = review(extract(join(dir, 'alternate-2021.pdf')))
  assert.deepEqual(alternate.returns.map(r => r.pages), [[1, 2]])
  assert.equal(alternate.returns[0].year, 2021)
  assert.equal(alternate.returns[0].rows.length, 50)
  assert.equal(alternate.ignored, 0)
  const [offset] = alternate.returns
  assert.deepEqual(row(offset, '1').observations, [{page: 1, dollars: 1200}])
  assert.equal(row(offset, '4b').status, 'review')
  assert.equal(row(offset, '9').calculated, 'unknown')
  assert.equal(row(offset, '12c').calculated, 29)
  assert.equal(row(offset, '12c').status, 'difference')
  assert.deepEqual(row(offset, '38').observations, [{page: 2, dollars: 12}])
  const interleaved = review(extract(join(dir, 'alternate-2021-mixed.pdf')))
  assert.deepEqual(interleaved.returns.map(r => r.pages), [[1, 3]])
  assert.deepEqual(interleaved.unassigned, [5])
  assert.equal(interleaved.ignored, 2)
  const split = review(extract(join(dir, 'split.pdf')))
  assert.equal(split.ignored, 3)
  const [old] = split.returns
  assert.deepEqual(old.pages, [3, 5])
  assert.equal(row(old, '7').observations[0].dollars, 1200)
  assert.equal(row(old, '8a').status, 'review')
  assert.equal(row(old, '22').calculated, 'unknown')
  assert.equal(row(old, '37').calculated, 'unknown')
  console.log('PDF checks passed for mixed packets, repeated copies and 2010–2026 federal forms.')
} finally {
  rmSync(dir, { recursive: true, force: true })
}
