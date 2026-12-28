import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const read = file => JSON.parse(readFileSync(new URL(file, import.meta.url)))
export const catalog = { ...read('catalog.json'), attachments: [read('schedule-1.json')] }
const requireThat = (test, message) => { if (!test) throw new Error(message) }
const id = value => typeof value === 'string' && /^[a-z][a-z0-9_]*$/.test(value)

// Only raw inputs may be forward references (e.g. penalty on 38). Computed
// dependencies must precede the row, so no cycle can enter the program.
function compileForm(data, document) {
  const bounded = [...data.nonnegative, ...(data.nonpositive ?? [])]
  requireThat(new Set(bounded).size === bounded.length &&
    bounded.every(key => Object.hasOwn(data.inputs, key)), 'invalid input bound')
  requireThat(Object.values(data.inputs).every(value => typeof value === 'string' && value.trim()), 'missing input description')
  const layouts = {}
  for (const [name, layout] of Object.entries(data.layouts)) {
    requireThat(id(name), 'invalid layout')
    const rules = { ...data.rules }
    const order = layout.lines.flatMap(entry => {
      if (Array.isArray(entry)) return [entry]
      requireThat(id(entry) && Object.hasOwn(data.sections, entry), 'unknown section')
      const section = data.sections[entry]
      for (const [key, rule] of Object.entries(section.rules)) {
        requireThat(!Object.hasOwn(rules, key), 'duplicate section rule')
        rules[key] = rule
      }
      return section.lines
    })
    // Layouts can replace a shared calculation or introduce a local subtotal.
    Object.assign(rules, layout.rules)
    const names = [...Object.keys(data.inputs), ...Object.keys(rules)]
    requireThat(names.every(id) && new Set(names).size === names.length, 'invalid or ambiguous concept')
    const latest = new Map()
    const printed = new Set()
    const rows = []
    const inputs = new Map()
    order.forEach((tuple, i) => {
      if (tuple.length === 2 && Object.hasOwn(data.inputs, tuple[1])) inputs.set(tuple[1], i)
    })
    for (const tuple of order) {
      const [line, key, role] = tuple
      requireThat(typeof line === 'string' && /^[1-9][0-9]?[a-z]?$/.test(line) && !printed.has(line), 'invalid or duplicate line')
      requireThat(names.includes(key) && (tuple.length === 2 || (tuple.length === 3 && role === 'copy')), 'invalid occurrence')
      const copy = role === 'copy'
      requireThat(latest.has(key) === copy, 'duplicate concept or orphan copy')
      const input = data.nonnegative.includes(key) ? 'nonnegative_input'
        : data.nonpositive?.includes(key) ? 'nonpositive_input' : 'input'
      const expression = copy ? ['copy', key] : inputs.has(key) ? [input] : rules[key]
      requireThat(Array.isArray(expression), 'invalid expression')
      const [op, ...args] = expression
      const valid = (op === 'sum' && args.length >= 2) ||
        (op === 'subtract' && args.length === 2) ||
        (op === 'positive_difference' && [2, 3].includes(args.length)) ||
        (op === 'allocated_remainder' && args.length === 3)
      requireThat(copy || inputs.has(key) || valid, 'invalid operation or arity')
      requireThat(new Set(args).size === args.length, 'duplicate operand')
      const refs = args.map(arg => {
        requireThat(latest.has(arg) || inputs.has(arg), 'missing or cyclic dependency: ' + arg)
        return latest.get(arg) ?? inputs.get(arg)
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
      source === `https://www.irs.gov/pub/irs-prior/${document}--${year}.pdf`, 'invalid or duplicate edition')
    editions.add(key)
  }
  const used = new Set(data.editions.map(edition => edition.layout))
  requireThat(Object.keys(layouts).length > 0 && Object.keys(layouts).every(name => used.has(name)), 'unused layout')
  return layouts
}

// Resolve transfers once. Supporting rows precede the parent and cannot reference it.
// The destination becomes a copy in whole dollars, never a second editable cents input.
function link(parent, support, { form, transfers }) {
  const linked = support.map(row => ({ ...row, line: form + ':' + row.line }))
  const destinations = new Map()
  requireThat(transfers.length > 0, 'missing transfers')
  for (const {from, to} of transfers) {
    const index = support.findIndex(row => row.line === from)
    const target = parent.find(row => row.line === to)
    requireThat(index >= 0 && support[index].refs.length && target?.op === 'input' &&
      target.key === support[index].key && !destinations.has(to), 'invalid transfer')
    destinations.set(to, index)
  }
  const keys = new Set(support.map(row => row.key))
  for (const row of parent) {
    if (destinations.has(row.line)) {
      linked.push({ ...row, op: 'copy', refs: [destinations.get(row.line)] })
    } else {
      requireThat(!keys.has(row.key), 'unlinked concept collision')
      linked.push({ ...row, refs: row.refs.map(i => i + support.length) })
    }
  }
  return linked
}

export function compile(data) {
  requireThat(data.schemaVersion === 3 && data.jurisdiction === 'US' && data.form === '1040', 'unknown schema')
  requireThat(data.inputUnit === 'integer_cents' && data.outputUnit === 'whole_dollars' &&
    data.rounding === 'completed_line_half_away_from_zero', 'unsupported units or rounding')
  const layouts = compileForm(data, 'f1040')
  const programs = data.editions.map(({year, revision, layout}) => ({year, revision, layout}))
  for (const attachment of data.attachments) {
    const { form } = attachment
    const schedule = typeof form === 'string' && /^schedule_([1-9][0-9]*)$/.exec(form)
    requireThat(schedule, 'invalid attachment')
    const forms = compileForm(attachment, 'f1040s' + schedule[1])
    for (const {year, revision, layout} of attachment.editions) {
      const parent = data.editions.find(e => e.year === year)
      requireThat(parent, 'missing parent edition')
      const name = `linked_${form}_${year}`
      requireThat(!Object.hasOwn(layouts, name), 'duplicate linked layout')
      layouts[name] = link(layouts[parent.layout], forms[layout], attachment)
      programs.push({ ...parent, layout: name, attachment: [form, year, revision] })
    }
  }
  return { layouts, programs, editions: data.editions, digest: createHash('sha256').update(JSON.stringify(data)).digest('hex') }
}

// Emit data only. The native consumers do not require a JSON parser, filesystem or JS runtime.
export function generate(dir, data = catalog) {
  const { layouts, programs, digest } = compile(data)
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
  const cases = format => programs.map(({year, revision, layout, attachment}) => format(year, revision, layout, attachment)).join('\n')
  write('catalog.ts', `export const digest = "${digest}"
export type Row = {
  line: string
  key: string
  op: 'input' | 'nonnegative_input' | 'nonpositive_input' | 'allocated_remainder' | 'copy' | 'sum' | 'subtract' | 'positive_difference'
  refs: number[]
}
const rows: Record<string, Row[]> = {
${ts}
}
export type Attachment = readonly [form: string, year: number, revision: string]
export function lookup(year: number, revision: string, attachment?: Attachment): Row[] | undefined {
${cases((y, r, l, a) => {
  const matches = a ? `Array.isArray(attachment) && attachment.length === 3 && attachment[0] === "${a[0]}" && attachment[1] === ${a[1]} && attachment[2] === "${a[2]}"` : 'attachment === undefined'
  return `  if (year === ${y} && revision === "${r}" && ${matches}) return rows.${l}`
})}
  return undefined
}`)
  write('catalog.php', `<?php
declare(strict_types=1);
namespace FormPilot;
const DIGEST = "${digest}";
const LAYOUTS = [
${php}
];
function lookup(int $year, string $revision, ?array $attachment = null): ?array {
    return match ([$year, $revision, $attachment]) {
${cases((y, r, l, a) => `        [${y}, "${r}", ${JSON.stringify(a ?? null)}] => LAYOUTS["${l}"],`)}
        default => null,
    };
}`)
  write('catalog.rs', `pub const DIGEST: &str = "${digest}";
pub enum Op { Input, NonnegativeInput, NonpositiveInput, AllocatedRemainder, Copy, Sum, Subtract, PositiveDifference }
pub struct Row(pub &'static str, pub &'static str, pub Op, pub &'static [usize]);
${rs}
pub type Attachment<'a> = (&'a str, u16, &'a str);
pub fn lookup(year: u16, revision: &str, attachment: Option<Attachment<'_>>) -> Option<&'static [Row]> {
    match (year, revision, attachment) {
${cases((y, r, l, a) => `        (${y}, "${r}", ${a ? `Some(("${a[0]}", ${a[1]}, "${a[2]}"))` : 'None'}) => Some(${l.toUpperCase()}),`)}
        _ => None,
    }
}`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) generate(process.argv[2])
