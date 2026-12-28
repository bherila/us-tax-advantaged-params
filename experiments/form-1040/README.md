# Experimental Form 1040 catalog

This source-only pilot covers the amount lines from 9 through 15 on three US federal editions.
It takes completed amounts from earlier lines and schedules. The caller determines eligibility,
chooses the deduction and resolves inputs from supporting forms. This experiment neither prepares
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
every operand is numeric before a total can be shown. A missing amount blocks only its
dependents. A typical amount formula is `=IF(G12="OK",SUM(D3:D10),G12)`. The Snapshot sheet contains only supplied values. The check opens the
saved file, recalculates live cells with PhpSpreadsheet, changes an input, clears another and checks
a deliberately different frozen amount. This exercises the spreadsheet library's evaluator.
Desktop spreadsheet interoperability remains a separate check.

To inspect the generated definitions, pass an empty scratch directory to
`node experiments/form-1040/compiler.mjs`. The test builds all three modules in a temporary
directory, so there are no generated files to commit. The shared digest covers the compact
JSON serialization of the parsed catalog in source key order.

## Scope by edition

| Capability | 2023 and 2024 | 2025 | 2026 |
| --- | --- | --- | --- |
| Map printed amount lines and reconcile already-read amounts | 9–15 | 9–11a, 11b, 12e, 13a, 13b, 14–15 | Unsupported |
| Calculate totals in PHP, TypeScript and Rust | 9, 11, 14, 15 | 9, 11a, 14, 15 and a copy on 11b | Unsupported |
| Live XLSX formulas | Same arithmetic | Same arithmetic and copy | Unsupported |
| PDF text recognition, field coordinates and rendering | Outside pilot | Outside pilot | Outside pilot |

The application supplies the form instance. Lookups require an exact year and revision within
the single US 1040 catalog. An unknown pair yields `unsupported_edition`. Each row in
`catalog.json` binds a printed line to a stable concept. Only an explicit copy may repeat a
concept. Operand indices refer to earlier rows of the same edition. In 2025 line 15 therefore
uses the repeated AGI on 11b. Rules cannot form cycles or evaluate arbitrary code.

| Printed amount | Dependency or calculation |
| --- | --- |
| 9 | Sum completed lines 1z, 2b, 3b, 4b, 5b, 6b, 7 (7a for 2025) and 8 |
| 10 | Supplied Schedule 1 line 26 |
| 11 or 11a | Line 9 less line 10 |
| 11b in 2025 | Copy 11a, retain both observations when comparing |
| 12 or 12e | Supplied standard or itemized deduction. 2025 checkboxes 12a–d are outside the arithmetic |
| 13 or 13a | Supplied qualified business income deduction |
| 13b in 2025 | Supplied Schedule 1-A line 38 |
| 14 | Add the deduction inputs for this edition |
| 15 | Subtract 14 from AGI with a floor of zero |

## Values and checks

The pilot uses whole-dollar reporting. Each input is a completed line total in integer cents,
bounded to ±1,000,000,000,000 cents to keep every intermediate exact across the three runtimes.
Aggregate the underlying items with their cents **before** supplying a line total. Round each
completed input once to whole dollars, with half ties away from zero. The signed tie convention
is explicit in the pilot. Calculations over printed rows then use whole dollars.

Each result is a list of printed line, concept and value triples. Values are whole dollars or
`blank`, `unknown`, `inapplicable` or `unsupported`. Missing inputs are unknown. An arithmetic
operation with any nonnumeric operand stays unknown. Supply an explicit zero when the amount
is known to be zero. Unexpected keys and invalid amounts fail validation.

The TypeScript comparison example retains each observation's line, page and confidence.
A conflicting observation takes precedence over a match. Observations never overwrite the
computed figures. Observations are for one return instance and must already be in whole dollars.

The independent inventory and synthetic expected values live in `check.mjs` and `vectors.json`.
A negative control changes AGI subtraction to addition in a temporary catalog. The independently
derived example must catch that change even though the altered rule is syntactically valid.
This is a separate contract from the package's account scenarios and conformance vectors.

## Review questions

- Can the same concept and copy semantics represent later editions without coupling identifiers to printed positions?
- Which unavailable states should block arithmetic for an individual form? This pilot always blocks.
- Should a future catalog ship separately? Keep schema versions independent of form revisions and require a source review for each supported edition before expanding coverage.
