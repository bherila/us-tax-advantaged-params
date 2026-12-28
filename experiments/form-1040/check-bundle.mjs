import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, symlinkSync, truncateSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildBundle } from './build-bundle.mjs'
import { catalog } from './compiler.mjs'
import { extract, review, summary } from './review-pdf.mjs'

const dir = mkdtempSync(join(tmpdir(), 'form-bundle-'))
const root = fileURLToPath(new URL('.', import.meta.url))
const bundle = join(dir, 'portable reader')
const digest = input => createHash('sha256').update(input).digest('hex')
const manifest = base => JSON.parse(readFileSync(join(base, 'manifest.json')))

try {
  // Relocate into an ESM application without node_modules, and invoke via a symlink.
  writeFileSync(join(dir, 'package.json'), '{"type":"module"}')
  const build = join(dir, 'build')
  execFileSync(process.execPath, [join(root, 'build-bundle.mjs'), build], { cwd: dir })
  renameSync(build, bundle)
  assert.throws(() => buildBundle(bundle), /EEXIST/)
  buildBundle(build)
  const first = manifest(bundle)
  assert.deepEqual(first, manifest(build))
  assert.equal(first.manifestVersion, 1)
  assert.equal(first.catalogSchemaVersion, catalog.schemaVersion)
  assert.equal(first.catalogDigest, digest(JSON.stringify(catalog)))
  assert.equal(first.reportVersion, 1)
  const editions = ['historical-layouts.json', 'pdf-layouts.json'].flatMap(name =>
    Object.keys(JSON.parse(readFileSync(join(bundle, name)))).map(Number))
  assert.deepEqual(first.federal1040Years, editions)
  const files = readdirSync(bundle, { recursive: true, withFileTypes: true })
    .filter(e => e.isFile()).map(e => e.parentPath === bundle ? e.name : 'bindings/' + e.name)
  assert.deepEqual(files.sort(), [...Object.keys(first.sha256), 'manifest.json'].sort())
  for (const [file, checksum] of Object.entries(first.sha256)) {
    assert.equal(digest(readFileSync(join(bundle, file))), checksum, file)
  }
  for (const ext of ['ts', 'rs', 'php']) {
    assert.ok(readFileSync(join(bundle, 'bindings/catalog.' + ext), 'utf8').includes(first.catalogDigest))
    assert.deepEqual(readFileSync(join(bundle, 'bindings/evaluate.' + ext)), readFileSync(join(root, 'evaluate.' + ext)))
  }

  execFileSync(process.env.PDF_TEST_PYTHON || 'python3', [join(root, 'pdf_fixtures.py'), dir])
  execFileSync(process.env.PDF_TEST_PYTHON || 'python3', ['-B', join(root, 'historical_fixtures.py'), dir])
  for (const script of ['combined_2018_fixtures.py', 'whole_dollar_fixtures.py', 'alternate_2021_fixtures.py']) {
    execFileSync(process.env.PDF_TEST_PYTHON || 'python3', ['-B', join(root, script), dir])
  }
  const reader = join(dir, 'reader.mjs')
  symlinkSync(join(bundle, 'review-pdf.mjs'), reader)
  function run(code, ...args) {
    const result = spawnSync(process.execPath, [reader, ...args], { cwd: dir, encoding: 'utf8', timeout: 30000 })
    assert.equal(result.status, code, result.stderr)
    if (code === 1) {
      assert.equal(result.stdout, '')
      assert.match(result.stderr, /^Review failed\./)
      assert.ok(!result.stderr.includes(dir) && !result.stderr.includes('CANARY'))
      return
    }
    assert.equal(result.stderr, '')
    return JSON.parse(result.stdout)
  }
  for (const name of ['split.pdf', 'combined-2018.pdf', 'whole-dollar.pdf', 'alternate-2021.pdf']) {
    assert.deepEqual(run(0, '--json', name), review(extract(join(dir, name))))
  }
  const expected = review(extract(join(dir, 'mixed.pdf')))
  assert.equal(expected.reportVersion, first.reportVersion)
  assert.equal(expected.catalogDigest, first.catalogDigest)
  assert.deepEqual(run(0, '--json', 'mixed.pdf'), expected)
  assert.deepEqual(run(0, 'mixed.pdf', 'summary.html'), JSON.parse(JSON.stringify(summary(expected))))
  assert.match(readFileSync(join(dir, 'summary.html'), 'utf8'), /Federal return review/)
  assert.deepEqual(run(2, '--json', 'unsupported.pdf'), {
    reportVersion: 1, catalogDigest: first.catalogDigest, pages: 1, ignored: 1, unassigned: [], returns: [],
  })
  run(1, 'mixed.pdf', join(bundle, 'CANARY.json'))
  writeFileSync(join(dir, 'CANARY.pdf'), 'private-CANARY')
  run(1, '--json', 'CANARY.pdf')
  truncateSync(join(dir, 'CANARY.pdf'), 25 * 1024 * 1024 + 1)
  run(1, '--json', 'CANARY.pdf')

  // Exercise limits on small in-memory streams without storing large PDFs.
  execFileSync('python3', ['-B', '-c', `
from io import BytesIO
import read_pdf as reader

try:
    reader.extract("../CANARY.pdf")
except ValueError as error:
    assert str(error) == "invalid PDF size"
else:
    raise AssertionError("input size limit")

def refused(xml, expected):
    try:
        list(reader.bbox_pages(BytesIO(xml)))
    except ValueError as error:
        assert str(error) == expected
    else:
        raise AssertionError(expected)

refused(b'<doc>' + b'<page/>' * 501 + b'</doc>', "too many pages")
refused(b'<page>' + b'<word/>' * 20001 + b'</page>', "page too dense")
reader.MAX_BBOX_BYTES = 65536
refused(b'<page>' + b' ' * 65536 + b'</page>', "text layer too large")
`], { cwd: bundle })
  console.log('Portable catalog, reproducible manifest, isolated PDF reader and resource limits passed.')
} finally {
  rmSync(dir, { recursive: true, force: true })
}
