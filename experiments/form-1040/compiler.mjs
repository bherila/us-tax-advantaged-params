import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

export const catalog = JSON.parse(readFileSync(new URL('catalog.json', import.meta.url)))
const requireThat = (test, message) => { if (!test) throw new Error(message) }
const id = value => typeof value === 'string' && /^[a-z][a-z_]*$/.test(value)
const layoutName = value => /^[a-z][a-z0-9_]*$/.test(value)

// Resolve references once. A reference can only name a completed line in this edition,
// which also rules out cycles. Later references use the latest printed copy.
export function compile(data) {
  requireThat(data.schemaVersion === 1 && data.jurisdiction === 'US' && data.form === '1040', 'unknown schema')
  requireThat(data.inputUnit === 'integer_cents' && data.outputUnit === 'whole_dollars' &&
    data.rounding === 'completed_line_half_away_from_zero', 'unsupported units or rounding')
  const layouts = {}
  for (const [name, layout] of Object.entries(data.layouts)) {
    requireThat(layoutName(name), 'invalid layout')
    // A layout can replace a shared rule or add a subtotal that only its editions print.
    const rules = { ...data.rules, ...layout.rules }
    const names = [...Object.keys(data.inputs), ...Object.keys(rules)]
    requireThat(names.every(id) && new Set(names).size === names.length, 'invalid or ambiguous concept')
    const latest = new Map()
    const printed = new Set()
    const rows = []
    for (const tuple of layout.lines) {
      const [line, key, role] = tuple
      requireThat(typeof line === 'string' && /^[1-9][0-9]?[a-z]?$/.test(line) && !printed.has(line), 'invalid or duplicate line')
      requireThat(names.includes(key) && (tuple.length === 2 || (tuple.length === 3 && role === 'copy')), 'invalid occurrence')
      const copy = role === 'copy'
      requireThat(latest.has(key) === copy, 'duplicate concept or orphan copy')
      const expression = copy ? ['copy', key] : Object.hasOwn(data.inputs, key) ? ['input'] : rules[key]
      requireThat(Array.isArray(expression), 'invalid expression')
      const [op, ...args] = expression
      const valid = op === 'sum' ? args.length >= 2 : ['subtract', 'positive_difference'].includes(op) && args.length === 2
      requireThat(copy || op === 'input' && Object.hasOwn(data.inputs, key) || valid, 'invalid operation or arity')
      requireThat(new Set(args).size === args.length, 'duplicate operand')
      const refs = args.map(arg => {
        requireThat(latest.has(arg), 'missing or cyclic dependency: ' + arg)
        return latest.get(arg)
      })
      latest.set(key, rows.length)
      printed.add(line)
      rows.push({ line, key, op, refs })
    }
    requireThat(Object.keys(rules).every(key => latest.has(key)), 'missing calculated line')
    layouts[name] = rows
  }
  const editions = new Set()
  for (const {year, revision, layout, source} of data.editions) {
    const key = year + '/' + revision
    requireThat(Number.isInteger(year) && year >= 1913 && year <= 9999 && revision === String(year) &&
      !editions.has(key) && Object.hasOwn(layouts, layout) &&
      source === 'https://www.irs.gov/pub/irs-prior/f1040--' + year + '.pdf', 'invalid or duplicate edition')
    editions.add(key)
  }
  const used = new Set(data.editions.map(edition => edition.layout))
  requireThat(Object.keys(layouts).length > 0 && Object.keys(layouts).every(name => used.has(name)), 'unused layout')
  return { layouts, editions: data.editions, digest: createHash('sha256').update(JSON.stringify(data)).digest('hex') }
}

// Emit data only. The native consumers do not require a JSON parser, filesystem or JS runtime.
export function generate(dir, data = catalog) {
  const { layouts, editions, digest } = compile(data)
  const write = (file, text) => writeFileSync(join(dir, file), text + '\n')
  const entries = Object.entries(layouts)
  const ts = entries.map(([name, rows]) => '  ' + name + ': [\n' +
    rows.map(row => '    ' + JSON.stringify(row) + ',').join('\n') + '\n  ],').join('\n')
  const php = entries.map(([name, rows]) => '    "' + name + '" => [\n' +
    rows.map(({line, key, op, refs}) => '        ' + JSON.stringify([line, key, op, refs]) + ',').join('\n') +
    '\n    ],').join('\n')
  const rs = entries.map(([name, rows]) => 'const ' + name.toUpperCase() + ': &[Row] = &[\n' +
    rows.map(({line, key, op, refs}) => {
      const variant = op.split('_').map(word => word[0].toUpperCase() + word.slice(1)).join('')
      return '    Row("' + line + '", "' + key + '", Op::' + variant + ', &' + JSON.stringify(refs) + '),'
    }).join('\n') + '\n];').join('\n')
  const cases = format => editions.map(({year, revision, layout}) => format(year, revision, layout)).join('\n')
  write('catalog.ts', `export const digest = "${digest}"
export type Row = {
  line: string
  key: string
  op: 'input' | 'copy' | 'sum' | 'subtract' | 'positive_difference'
  refs: number[]
}
const rows: Record<string, Row[]> = {
${ts}
}
export function lookup(year: number, revision: string): Row[] | undefined {
${cases((y, r, l) => `  if (year === ${y} && revision === "${r}") return rows.${l}`)}
  return undefined
}`)
  write('catalog.php', `<?php
declare(strict_types=1);
namespace FormPilot;
const DIGEST = "${digest}";
const LAYOUTS = [
${php}
];
function lookup(int $year, string $revision): ?array {
    return match ([$year, $revision]) {
${cases((y, r, l) => `        [${y}, "${r}"] => LAYOUTS["${l}"],`)}
        default => null,
    };
}`)
  write('catalog.rs', `pub const DIGEST: &str = "${digest}";
pub enum Op { Input, Copy, Sum, Subtract, PositiveDifference }
pub struct Row(pub &'static str, pub &'static str, pub Op, pub &'static [usize]);
${rs}
pub fn lookup(year: u16, revision: &str) -> Option<&'static [Row]> {
    match (year, revision) {
${cases((y, r, l) => `        (${y}, "${r}") => Some(${l.toUpperCase()}),`)}
        _ => None,
    }
}`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) generate(process.argv[2])
