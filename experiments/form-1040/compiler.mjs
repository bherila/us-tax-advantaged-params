import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const read = file => JSON.parse(readFileSync(new URL(file, import.meta.url)))
export const catalog = {
  ...read('catalog.json'),
  historical: read('historical-catalog.json'),
  attachments: ['1', '1a', '2', '3'].map(number => read(`schedule-${number}.json`)),
}
const requireThat = (test, message) => { if (!test) throw new Error(message) }
const id = value => typeof value === 'string' && /^[a-z][a-z0-9_]*$/.test(value)

// Only raw inputs may be forward references (e.g. penalty on 38). Computed
// dependencies must precede the row, so no cycle can enter the program.
function compileForm(data, document) {
  // A caller that holds only the total may supply it in place of its parts.
  const suppliedTotals = new Set(data.suppliedTotals ?? [])
  const usedTotals = new Set()
  const layouts = {}
  for (const [name, layout] of Object.entries(data.layouts)) {
    requireThat(id(name), 'invalid layout')
    // A concept such as wages or total tax can be a reported input in
    // one layout and a calculated subtotal in another.
    const descriptions = { ...data.inputs, ...layout.inputs }
    const nonnegative = [...data.nonnegative, ...(layout.nonnegative ?? [])]
    const nonpositive = [...(data.nonpositive ?? []), ...(layout.nonpositive ?? [])]
    const bounded = [...nonnegative, ...nonpositive]
    requireThat(new Set(bounded).size === bounded.length &&
      bounded.every(key => Object.hasOwn(descriptions, key)), 'invalid input bound')
    requireThat(Object.values(descriptions).every(value => typeof value === 'string' && value.trim()), 'missing input description')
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
    const names = [...Object.keys(data.inputs), ...Object.keys(layout.inputs ?? {}), ...Object.keys(rules)]
    requireThat(names.every(id) && new Set(names).size === names.length, 'invalid or ambiguous concept')
    const latest = new Map()
    const printed = new Set()
    const rows = []
    const inputs = new Map()
    order.forEach((tuple, i) => {
      if (tuple.length === 2 && Object.hasOwn(descriptions, tuple[1])) inputs.set(tuple[1], i)
    })
    for (const tuple of order) {
      const [line, key, role] = tuple
      requireThat(typeof line === 'string' && /^[1-9][0-9]?[a-z]?$/.test(line) && !printed.has(line), 'invalid or duplicate line')
      requireThat(names.includes(key) && (tuple.length === 2 || (tuple.length === 3 && role === 'copy')), 'invalid occurrence')
      const copy = role === 'copy'
      requireThat(latest.has(key) === copy, 'duplicate concept or orphan copy')
      const input = nonnegative.includes(key) ? 'nonnegative_input'
        : nonpositive.includes(key) ? 'nonpositive_input' : 'input'
      const expression = copy ? ['copy', key] : inputs.has(key) ? [input] : rules[key]
      requireThat(Array.isArray(expression), 'invalid expression')
      const [op, ...args] = expression
      const valid = (op === 'sum' && args.length >= 2) ||
        (op === 'subtract' && args.length === 2) ||
        (op === 'positive_difference' && [2, 3].includes(args.length)) ||
        (op === 'allocated_remainder' && args.length === 3)
      requireThat(copy || inputs.has(key) || valid, 'invalid operation or arity')
      requireThat(new Set(args).size === args.length, 'duplicate operand')
      const supplied = suppliedTotals.has(key) && !copy && !inputs.has(key)
      if (supplied) {
        // The sum of these parts cannot be negative, so neither can a supplied total.
        requireThat(op === 'sum' && args.every(arg => nonnegative.includes(arg)), 'invalid supplied total')
        usedTotals.add(key)
      }
      const refs = args.map(arg => {
        requireThat(latest.has(arg) || inputs.has(arg), 'missing or cyclic dependency: ' + arg)
        return latest.get(arg) ?? inputs.get(arg)
      })
      latest.set(key, rows.length)
      printed.add(line)
      rows.push({ line, key, op: supplied ? 'sum_or_supplied' : op, refs })
    }
    requireThat(Object.keys(rules).every(key => latest.has(key)), 'missing calculated line')
    layouts[name] = rows
  }
  requireThat(usedTotals.size === suppliedTotals.size, 'invalid supplied total')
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

// Keep result rows in printed order. A form may read a parent subtotal and
// return a deduction to a later parent line, so calculation order is separate.
function link(parent, selected) {
  const rows = []
  function append(block, prefix) {
    const start = rows.length
    for (const row of block) {
      rows.push({ ...row, line: prefix + row.line, refs: row.refs.map(i => start + i) })
    }
  }
  for (const {form, support} of selected) append(support, form + ':')
  append(parent, '')
  const indices = new Map(rows.map((row, i) => [row.line, i]))
  function copy(from, to) {
    const index = indices.get(from)
    const source = rows[index]
    const target = rows[indices.get(to)]
    requireThat(source?.refs.length && target && !target.refs.length && target.key === source.key, 'invalid transfer')
    target.op = 'copy'
    target.refs = [index]
  }
  for (const {form, transfers, imports = []} of selected) {
    requireThat(transfers.length > 0, 'missing transfers')
    for (const {from, to} of imports) copy(from, form + ':' + to)
    for (const {from, to} of transfers) copy(form + ':' + from, to)
  }
  const keys = rows.filter(row => row.op !== 'copy').map(row => row.key)
  requireThat(new Set(keys).size === keys.length, 'unlinked concept collision')

  const order = []
  const active = new Set()
  const done = new Set()
  function visit(i) {
    if (done.has(i) || !rows[i].refs.length) return
    requireThat(!active.has(i), 'cyclic form dependency')
    active.add(i)
    rows[i].refs.forEach(visit)
    active.delete(i)
    done.add(i)
    order.push(i)
  }
  rows.forEach((_, i) => visit(i))
  return { rows, order }
}

export function compile(data) {
  requireThat(data.schemaVersion === 6 && data.jurisdiction === 'US' && data.form === '1040', 'unknown schema')
  requireThat(data.inputUnit === 'integer_cents' && data.outputUnit === 'whole_dollars' &&
    data.rounding === 'completed_line_half_away_from_zero', 'unsupported units or rounding')
  // Each family owns its input/rule namespace. A reported total in one edition
  // (e.g. 2018 AGI) can become a calculation in another without changing keys.
  const parents = new Map()
  const editions = []
  for (const family of [...(data.historical ?? []), data]) {
    const layouts = compileForm(family, 'f1040')
    for (const edition of family.editions) {
      requireThat(!parents.has(edition.year), 'duplicate edition')
      parents.set(edition.year, layouts[edition.layout])
      editions.push(edition)
    }
  }
  const names = new Set()
  const available = new Map(editions.map(e => [e.year, []]))
  for (const attachment of data.attachments) {
    const { form } = attachment
    const schedule = typeof form === 'string' && /^schedule_([1-9][0-9]*[a-z]?)$/.exec(form)
    requireThat(schedule, 'invalid attachment')
    requireThat(!names.has(form), 'duplicate attachment')
    names.add(form)
    const forms = compileForm(attachment, 'f1040s' + schedule[1])
    for (const {year, revision, layout} of attachment.editions) {
      requireThat(available.has(year), 'missing parent edition')
      // An edition can renumber the lines that a schedule exchanges with its parent.
      const transfers = attachment.layouts[layout].transfers ?? attachment.transfers
      available.get(year).push({ ...attachment, transfers, revision, support: forms[layout] })
    }
  }
  // Compile each supported combination once. The four schedules in this pilot
  // give at most 16 plans per edition. Intern identical rows during generation.
  const programs = []
  for (const {year, revision} of editions) {
    const sets = [[]]
    for (const form of available.get(year)) sets.push(...sets.map(set => [...set, form]))
    for (const selected of sets) {
      const attachments = selected.map(a => [a.form, year, a.revision])
      programs.push({ year, revision, attachments, ...link(parents.get(year), selected) })
    }
  }
  return { programs, editions, digest: createHash('sha256').update(JSON.stringify(data)).digest('hex') }
}

// Emit data only. Native consumers need no JSON parser, filesystem or JS runtime.
export function generate(dir, data = catalog) {
  const { programs, digest } = compile(data)
  const write = (file, text) => writeFileSync(join(dir, file), text + '\n')
  const unique = new Map()
  const pool = []
  function intern(row) {
    const key = JSON.stringify(row)
    if (!unique.has(key)) {
      unique.set(key, pool.length)
      pool.push(row)
    }
    return unique.get(key)
  }
  const plans = programs.map(({year, revision, attachments, rows, order}) =>
    [year, revision, attachments, rows.map(intern), order])
  const lines = values => values.map(v => '    ' + JSON.stringify(v) + ',').join('\n')
  write('catalog.ts', `export const digest = "${digest}"
export type Row = {
  line: string
  key: string
  op: 'input' | 'nonnegative_input' | 'nonpositive_input' | 'allocated_remainder' | 'copy' | 'sum' | 'sum_or_supplied' | 'subtract' | 'positive_difference'
  refs: number[]
}
export type Attachment = readonly [form: string, year: number, revision: string]
const pool: Row[] = [
${lines(pool)}
]
const plans: [number, string, Attachment[], number[], number[]][] = [
${lines(plans)}
]
export function lookup(year: number, revision: string, attachments: readonly Attachment[]) {
  for (const [y, r, required, indices, order] of plans) {
    if (year === y && revision === r && required.length === attachments.length &&
      required.every(item => attachments.some(a => Array.isArray(a) && a.length === 3 && item.every((v,i) => v === a[i])))) {
      return { rows: indices.map(i => pool[i]), order }
    }
  }
  return undefined
}`)
  write('catalog.php', `<?php
declare(strict_types=1);
namespace FormPilot;
const DIGEST = "${digest}";
const ROWS = [
${lines(pool.map(({line, key, op, refs}) => [line, key, op, refs]))}
];
const PLANS = [
${lines(plans)}
];
function lookup(int $year, string $revision, ?array $attachments = null): ?array {
    $attachments ??= [];
    if (is_string($attachments[0] ?? null)) {
        $attachments = [$attachments];
    }
    if (!array_is_list($attachments)) {
        return null;
    }
    foreach (PLANS as [$y, $r, $required, $indices, $order]) {
        if ($year !== $y || $revision !== $r || count($required) !== count($attachments)) {
            continue;
        }
        foreach ($required as $item) {
            if (!in_array($item, $attachments, true)) {
                continue 2;
            }
        }
        return [array_map(fn ($i) => ROWS[$i], $indices), $order];
    }
    return null;
}`)
  const rs = pool.map(({line, key, op, refs}) => {
    const variant = op.split('_').map(word => word[0].toUpperCase() + word.slice(1)).join('')
    return `    Row("${line}", "${key}", Op::${variant}, &${JSON.stringify(refs)}),`
  }).join('\n')
  const rustPlans = plans.map(([year, revision, required, indices, order]) => {
    const links = required.map(([f,y,r]) => `("${f}",${y},"${r}")`)
    return `    (${year}, "${revision}", &[${links}], &${JSON.stringify(indices)}, &${JSON.stringify(order)}),`
  }).join('\n')
  write('catalog.rs', `pub const DIGEST: &str = "${digest}";
pub enum Op { Input, NonnegativeInput, NonpositiveInput, AllocatedRemainder, Copy, Sum, SumOrSupplied, Subtract, PositiveDifference }
pub struct Row(pub &'static str, pub &'static str, pub Op, pub &'static [usize]);
pub type Attachment<'a> = (&'a str, u16, &'a str);
type Plan = (u16, &'static str, &'static [Attachment<'static>], &'static [usize], &'static [usize]);
static ROWS: &[Row] = &[
${rs}
];
static PLANS: &[Plan] = &[
${rustPlans}
];
pub fn lookup(year: u16, revision: &str, attachments: &[Attachment<'_>]) -> Option<(Vec<&'static Row>, &'static [usize])> {
    for &(y, r, required, indices, order) in PLANS {
        if year == y && revision == r && attachments.len() == required.len()
            && required.iter().all(|item| attachments.contains(item)) {
            return Some((indices.iter().map(|&i| &ROWS[i]).collect(), order));
        }
    }
    None
}`)
  return digest
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) generate(process.argv[2])
