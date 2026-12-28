// Installed as pdf-runtime.mjs in a portable bundle.
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

export const protectedRoot = fileURLToPath(new URL('.', import.meta.url))
const require = createRequire(import.meta.url)

export function runtime() {
  return { ...require('./bindings/catalog.js'), ...require('./bindings/evaluate.js') }
}
