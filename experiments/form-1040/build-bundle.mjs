import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { catalog, generate } from './compiler.mjs'

const root = dirname(fileURLToPath(import.meta.url))

export function buildBindings(dir) {
  const digest = generate(dir)
  copyFileSync(join(root, 'evaluate.ts'), join(dir, 'evaluate.ts'))
  // Keep CommonJS resolution stable even when installed beneath an ESM package.
  writeFileSync(join(dir, 'package.json'), '{"private":true,"type":"commonjs"}\n')
  execFileSync(resolve(root, '../../node_modules/.bin/tsc'), ['--strict', '--skipLibCheck', '--target',
    'es2022', '--module', 'commonjs', '--ignoreConfig', 'catalog.ts', 'evaluate.ts'], { cwd: dir })
  return digest
}

export function buildBundle(dir) {
  // Never mix artifacts from two builds or replace an existing installation.
  mkdirSync(dir)
  try {
    const bindings = join(dir, 'bindings')
    mkdirSync(bindings)
    const catalogDigest = buildBindings(bindings)
    for (const file of ['evaluate.php', 'evaluate.rs']) copyFileSync(join(root, file), join(bindings, file))
    const reader = ['review-pdf.mjs', 'report.mjs', 'read_pdf.py', 'pdf-layouts.json',
      'historical_pdf.py', 'historical-layouts.json', 'alternate_2021.py']
    for (const file of reader) copyFileSync(join(root, file), join(dir, file))
    copyFileSync(join(root, '../../LICENSE'), join(dir, 'LICENSE'))
    copyFileSync(join(root, 'bundled-runtime.mjs'), join(dir, 'pdf-runtime.mjs'))

    const files = ['LICENSE', ...reader, 'pdf-runtime.mjs', 'bindings/package.json',
      ...['php', 'rs', 'ts', 'js'].flatMap(ext => ['bindings/catalog.' + ext, 'bindings/evaluate.' + ext])]
    const sha256 = Object.fromEntries(files.sort().map(name =>
      [name, createHash('sha256').update(readFileSync(join(dir, name))).digest('hex')]))
    const manifest = {
      manifestVersion: 1,
      catalogSchemaVersion: catalog.schemaVersion,
      catalogDigest,
      reportVersion: 1,
      federal1040Years: [...catalog.historical, catalog].flatMap(group => group.editions.map(e => e.year)).sort((a, b) => a - b),
      sha256,
    }
    // A directory is complete only once its manifest has been written.
    writeFileSync(join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n')
  } catch (error) {
    rmSync(dir, { recursive: true, force: true })
    throw error
  }
}

// Earlier Node 22 releases lack import.meta.main. Follow symlinks to the entry point.
if (import.meta.main ?? (process.argv[1] && process.argv[1] !== '-' &&
    import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href)) {
  if (process.argv.length !== 3 || !process.argv[2]) throw new Error('Usage: node build-bundle.mjs NEW-DIRECTORY')
  buildBundle(resolve(process.argv[2]))
}
