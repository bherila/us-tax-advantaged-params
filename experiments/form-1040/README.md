# Experimental Form 1040 catalog

This source-only pilot covers monetary amounts on lines 1–38 of the 2023–2025 federal forms.
The caller determines eligibility, supplies the computed tax on line 16, chooses the deduction
and resolves inputs from supporting forms. This experiment neither prepares
a return nor changes the published scenario engine.

## Run it

Use Node 22+ with the root development dependencies installed, Rust 2021 or later, PHP 8.4+
with the spreadsheet extensions (including GD and ZIP), and Composer. From the repository root run

```sh
composer install --working-dir=experiments/form-1040 --no-plugins --no-scripts
node experiments/form-1040/check.mjs
```

To save a synthetic workbook, pass an unused output path ending in `.xlsx` as the final argument.
Edit blue input cells in integer cents. Column D shows whole dollars, E holds the initial amounts
and F shows their changes. The Check column (G) validates pasted inputs and ensures
each operand is numeric or explicitly marked `blank`. A missing amount blocks only its
dependents. For example, `=IF(G12="OK",SUM(D3:D10),G12)` computes wages. Column H
explains the operation in printed line numbers or names the external source. Green rows
are calculated, including copies. The Snapshot sheet contains only supplied values.
The check opens the saved file, recalculates live cells with PhpSpreadsheet, changes an input, clears another and checks
a deliberately different frozen amount. This exercises the spreadsheet library's evaluator.
Desktop spreadsheet interoperability remains a separate check.

To inspect the generated definitions, pass an empty scratch directory to
`node experiments/form-1040/compiler.mjs`. The test builds all three modules in a temporary
directory, so there are no generated files to commit. The shared digest covers the compact
JSON serialization of the parsed catalog in source key order.

## Scope by edition

| Capability | 2023 and 2024 | 2025 | 2026 |
| --- | --- | --- | --- |
| Map printed amount lines and reconcile already-read amounts | 54 occurrences, 1a–38 excluding reserved 30 | 57 occurrences, 1a–38 including 11b, 13b and 30 | Unsupported |
| Calculate totals in PHP, TypeScript and Rust | 15 derived amounts | 15 derived amounts and one copy | Unsupported |
| Live XLSX formulas | Same arithmetic | Same arithmetic and copy | Unsupported |
| PDF text recognition, field coordinates and rendering | Outside pilot | Outside pilot | Outside pilot |

The application supplies the form instance. Lookups require an exact year and revision within
the single US 1040 catalog. An unknown pair yields `unsupported_edition`. Each row in
`catalog.json` binds a printed line to a stable concept. Only an explicit copy may repeat a
concept. Load supplied amounts first. A formula can then use any input, including a penalty
printed later on line 38, but only earlier calculated rows. In 2025 line 15 uses the repeated
AGI on 11b. Rules cannot form cycles or evaluate arbitrary code.

A layout can include shared sections of printed lines and rules, override a shared rule or
add a subtotal of its own. To add an edition, define its layout and edition in `catalog.json`,
transcribe its lines and meanings in `check.mjs` and derive a vector from the published form.
The checks also run temporary 2021 and 2026 income and deduction examples in all three
languages. These exercise a layout-specific subtotal on 2021 line 12c and changes to 2026
lines 12f, 13a and 13b. Neither year is supported in the shipped catalog.

Experimental schema 2 replaces the schema 1 wage subtotal input with individual amounts
on 1a–1h. A reader with only the subtotal can compare an observation for 1z but must leave
missing details unknown. The compiler rejects version 1. All numeric keys refer to printed
amount boxes. Identifiers, checkboxes, signatures and payment instructions are outside scope.

| Printed amount | Dependency or calculation |
| --- | --- |
| 1z | Add 1a–1h. Exclude the combat pay election on 1i |
| 2–8 | Supply the individual amounts. Exempt interest, qualified dividends and gross distributions are shown separately and do not enter line 9 a second time |
| 9 | Sum completed lines 1z, 2b, 3b, 4b, 5b, 6b, 7 (7a for 2025) and 8 |
| 10 | Supplied Schedule 1 line 26 |
| 11 or 11a | Line 9 less line 10 |
| 11b in 2025 | Copy 11a, retain both observations when comparing |
| 12 or 12e | Supplied standard or itemized deduction. 2025 checkboxes 12a–d are outside the arithmetic |
| 13 or 13a | Supplied qualified business income deduction |
| 13b in 2025 | Supplied Schedule 1-A line 38 |
| 14 | Add the deduction inputs for this edition |
| 15 | Subtract 14 from AGI with a floor of zero |
| 16–18 | Supply 16 and Schedule 2 line 3 on 17. Add them on 18 |
| 19–22 | Add credits 19 and 20 on 21. Subtract 21 from 18 with a floor of zero |
| 23–24 | Add other taxes from Schedule 2 line 21 to line 22 |
| 25d | Add withholding on 25a–25c |
| 26 | Estimated payments including the amount applied from the previous year |
| 27–32 | Sum 27 (27a for 2025), 28, 29 and 31. Only 2025 includes the refundable adoption credit on 30 |
| 33 | Add 25d, 26 and 32 |
| 34 | Payments less total tax, floored at zero before any penalty |
| 35a | Refund the remainder after reducing 34 by penalty 38, flooring at zero, then deducting election 36 |
| 36 | Requested carry to next year after the penalty |
| 37 | Tax plus penalty less payments, floored at zero |
| 38 | Supplied estimated tax penalty. A cleared cell is unresolved |

See the [source inventory](../../SOURCES.md#experimental-form-1040-inventory).
Lines 36 and 38 reject negative input cents. If the election exceeds the available amount,
35a reports `invalid_allocation` and preserves the requested amount on 36. The amount owed
remains independent of the election. The pilot represents no refund and no balance as
numeric zero. It does not decide which zeroes to suppress when printing.

## Values and checks

The pilot uses whole-dollar reporting. Each input is a completed line total in integer cents,
bounded to ±1,000,000,000,000 cents to keep every intermediate exact across the three runtimes.
Aggregate the underlying items with their cents **before** supplying a line total. Round each
completed input once to whole dollars, with half ties away from zero. The signed tie convention
is explicit in the pilot. Calculations over printed rows then use whole dollars.

Each result is a list of printed line, concept and value triples. Values are whole dollars or
`blank`, `unknown`, `inapplicable` or `unsupported`. An excessive election returns `invalid_allocation` on 35a.
`blank` means the line was read and holds no
entry, as on most returns. It prints as `blank` and adds nothing to a total. `unknown` means the
line could not be read or was not supplied, and missing inputs are unknown. An operation with an
`unknown`, `inapplicable` or `unsupported` operand stays unknown. Unexpected keys and invalid
amounts fail validation. In the workbook, type `blank` for a blank line. A cleared cell is unknown,
because it does not say which was meant.

The TypeScript comparison example retains each observation's line, page and confidence. An
observation holds whole dollars or `blank`. A blank reading agrees with zero and conflicts with any
other amount on a copy of the same line. Leave out a line that could not be read.
A conflicting observation takes precedence over a match. Observations never overwrite the
computed figures. Observations are for one return instance.

The independent inventory and synthetic expected values live in `check.mjs` and `vectors.json`.
The synthetic examples start from explicit zero inputs listed in the fixture. Each expected
line omitted from an example is asserted to be zero. Neither convention applies at runtime.
A negative control changes AGI subtraction to addition in a temporary catalog. The independently
derived example must catch that change even though the altered rule is syntactically valid.
This is a separate contract from the package's account scenarios and conformance vectors.

## Review questions

- Can the same concept and copy semantics represent later editions without coupling identifiers to printed positions?
- Should an `inapplicable` line also count as zero? Only `blank` does in this pilot.
- Should a future catalog ship separately? Keep schema versions independent of form revisions and require a source review for each supported edition before expanding coverage.
