// Development checkout only. The portable reader loads prebuilt bindings instead.
import { mkdtempSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildBindings } from './build-bundle.mjs'

export const protectedRoot = fileURLToPath(new URL('../..', import.meta.url))
const require = createRequire(import.meta.url)

export function runtime() {
  const dir = mkdtempSync(join(tmpdir(), 'review-1040-'))
  try {
    buildBindings(dir)
    return { ...require(join(dir, 'catalog.js')), ...require(join(dir, 'evaluate.js')) }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
