# Experimental Form 1040 catalog

This source-only pilot covers numbered amounts on standard Form 1040 for 2010–2026,
Schedules 1, 2 and 3 for 2023–2026 and Schedule 1-A for 2025 and 2026.
The caller determines eligibility, supplies the computed tax, chooses the deduction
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
On the 2025 tabs, column I holds independently reported whole dollars. Column J compares
each reading with the calculation. Try changing Schedule 1 line 3 from 400 to 600 cents.
Form 1040 line 8 will match its reported $12, while Schedule 1 line 10 will differ from its
reported $10. Taxable income rises from $76 to $78. The snapshot stays at $76.

Try changing 2025 Schedule 2 line 2 from 100 to 500 cents. The $2 refund becomes $2
due. Then change Schedule 3 line 1 from 100 to 500 cents. The refund returns to $2.

The check opens the saved file, recalculates live cells with PhpSpreadsheet, edits inputs and checks
a deliberately different frozen amount. This exercises the spreadsheet library's evaluator.
Desktop spreadsheet interoperability remains a separate check.

To inspect the generated definitions, pass an empty scratch directory to
`node experiments/form-1040/compiler.mjs`. The test builds all three modules in a temporary
directory, so there are no generated files to commit. The shared digest covers the compact
JSON serialization of the assembled catalog, including all schedule files, in source key order.

## Build a portable catalog and offline reader

Use Node 22+ and the root development dependencies for this optional build.
Choose a new directory outside the checkout. A second build at the same path
fails to protect the first build.

```sh
node experiments/form-1040/build-bundle.mjs /path/to/new-bundle
node /path/to/new-bundle/review-pdf.mjs --json /path/to/packet.pdf
```

The resulting directory can move as a unit. It remains an experiment and is
excluded from the published packages.

- `bindings/` pairs each generated `catalog` with its `evaluate` implementation
  in PHP, Rust and TypeScript. Load the PHP files in that order. In Rust declare
  `mod catalog` and `mod evaluate` at the crate root. The directory also includes
  CommonJS output for Node. None of the three native evaluators needs a PDF tool.
- `review-pdf.mjs` uses those precompiled bindings. The reader only requires
  Node 22+, Python 3.10+ and Poppler at runtime. It performs no install or build.
- `manifest.json` versions the file inventory (`manifestVersion`), the form
  definitions (`catalogSchemaVersion`) and the JSON report (`reportVersion`)
  independently. The sorted `federal1040Years` list identifies supported main forms.
  The `catalogDigest` identifies the assembled catalog data.
  Evaluator and PDF layout changes can leave that digest unchanged. The `sha256`
  map covers the bytes of each payload file, excluding the manifest itself.
  Compare against a trusted manifest before installing a build.

## Review a local PDF

Use a trusted, text-based, US letter PDF. Install Python 3.10+, Poppler
(`pdftotext` and `pdftoppm`) and Node 22+. Running directly from the checkout
also requires the root development dependencies.
The reader works offline. Run the first command for counts only. An optional
new file outside this checkout saves the observations as HTML or JSON.

```sh
node experiments/form-1040/review-pdf.mjs /path/to/packet.pdf
node experiments/form-1040/review-pdf.mjs /path/to/packet.pdf /path/to/new-review.html
```

Use `--json INPUT.pdf` in place of the two positional arguments to stream a
full report to a trusted process. This mode includes sensitive amounts on
standard output. Keep it out of logs. An error exits 1 without a partial report.
Exit 2 still emits a report with an empty `returns` array.

Report version 1 includes `reportVersion`, `catalogDigest`, total `pages`, count
`ignored`, `unassigned` page numbers and `returns`. Each packet identifies its
year, forms, pages, issues and rows. Each row preserves its printed line,
concept key, page observations, calculated value and status. Amounts are
whole dollars. A source input has no separate calculated value. Reject
unsupported versions and check for catalog drift before comparing line keys.

The reader rejects files over 25 MiB, more than 500 pages, a bounding-box text
layer over 96 MiB or a page with over 20,000 word tokens. These limits do not
isolate the PDF tools. Use trusted files only.

Keep both documents and reports private. Reports contain sensitive amounts.
They omit the source path, metadata, free text and page images. The CLI creates
reports with owner-only permissions, refuses to overwrite files and changes no
inputs. Exit 2 means no supported main first page was found. Exit 1 indicates a
read, setup or output error. Exit 0 still requires inspection of flagged rows,
skipped pages and unresolved copies.

- Each page needs a matching federal header, year and at least 80% of the expected
  line labels in position. The 2018 first page has no amount rows, so three
  section labels confirm it instead. A single 2018 sheet can contain both sides.
  The lower half needs its own header, all 27 labels and matching horizontal
  rules. Both sides then share one physical page number. An additional reverse
  still counts as a duplicate.
  The alternate 2021 layout moves the front grid and shifts the reverse
  below line 27a. The reader verifies the printed labels, column dividers
  and row boundaries before accepting this layout.
  On 2023–2026 pages, a small vertical
  shift can also be verified against the printed horizontal rules.
  State returns, software instructions, worksheets,
  vouchers and other unrecognized pages are skipped. Skipped counts include
  unsupported or unreadable pages. There is no OCR or state parsing.
- A recognized Form 1040 first page starts a separate packet. Following recognized
  pages must have its year. A damaged main title block with some matching labels
  can end the prior packet. Missing sides of recognized forms, duplicate sides
  and unassigned pages are flagged. Same-year packets are compared and kept
  separate. This assumes normal print order. It cannot identify the filer,
  detect an entirely omitted schedule or reliably split interleaved returns.
- An amount needs its own label, visible ink and unambiguous whole-dollar text.
  A clear box with no text counts as blank. Missing labels, fractional dollars,
  images without readable text and ambiguous readings require review. Ink is
  sampled inside the box. For separate dollars and cents boxes, a nonzero or
  unclear cents entry requires review. Some older printouts omit the divider.
  To read a single box across both columns, the reader requires corroborating
  rows, visible boundaries and one aligned number with a trailing decimal
  point. A surviving divider rules out this fallback for that column.
  Invalid XML controls in words leave a
  replacement character so damaged digits cannot silently join. Check the original when text layers, margins, scaling
  or placement differ from the printed edition.
- The generated TypeScript evaluator receives only source inputs. Reported totals
  stay separate for comparison. A match checks a formula or transfer, including
  blank versus zero. It says nothing about the accuracy of source inputs or
  eligibility. No readable main-form amounts means all rows need review.

For the PDF regression suite only, install ReportLab in a Python environment
and run `node experiments/form-1040/check-pdf.mjs` and
`node experiments/form-1040/check-bundle.mjs`. Set `PDF_TEST_PYTHON` to its
interpreter if different from `python3`. Both build synthetic packets in a temporary
directory. No PDF or report is needed in the checkout.

## Scope by edition

The 2010–2022 editions support main-form PDF review, native calculations and
single-form spreadsheet checks. The sample workbook shows 2023–2026.
Earlier schedules, abbreviated or alternative forms and state returns are outside scope.

| Form 1040 edition | Examples of edition-specific treatment |
| --- | --- |
| 2010–2017 | Check income on 22 and AGI on 37 and 38. Use reported adjustments on 36 and 2010 total tax on 60 because of write-ins. |
| 2018 | Use reported lines 6, 7 and 10 when supporting amounts are outside the mapped boxes. Check tax after credits, total tax, payments and settlement. |
| 2019 | Separate IRA and pension amounts. Check 7b, 8b, 11a and 11b. |
| 2020–2022 | Include the 2020 adjustment on 10b and 2021 deduction on 12b in their respective subtotals. Use detailed wage lines starting in 2022. |

The following table describes the more recent editions.

| Capability | 2023 and 2024 | 2025 | 2026 |
| --- | --- | --- | --- |
| Map printed amount lines and reconcile already-read amounts | 54 occurrences, 1a–38 excluding reserved 30 | 57 occurrences, 1a–38 including 11b, 13b and 30 | 62 occurrences, adding 12f, 24b, 24c, 32b and 32c |
| Calculate totals in PHP, TypeScript and Rust | 15 derived amounts | 15 derived amounts and one copy | 17 derived amounts and one copy |
| Schedule 1 | 57 numbered amounts in 2023, 58 in 2024 | 58 numbered amounts | 58 numbered amounts |
| Schedule 1-A | Unsupported | 45 dollar amounts, including AGI from 1040 | 63 dollar amounts |
| Schedule 2 | 37 amounts in 2023, 45 in 2024 | 44 amounts | 50 amounts |
| Schedule 3 | 32 amounts | 32 amounts | 32 amounts |
| Live XLSX formulas | Up to four tabs per return, six transfers | Up to five tabs, eight transfers | Up to five tabs, eight transfers |
| Local PDF review of supported federal pages | 8 and 7 page layouts | 9 page layouts | 10 page layouts |

The application supplies the form instance. Lookups require an exact year and revision within
each US form. An unknown pair yields `unsupported_edition`. Each row in
`catalog.json` or `historical-catalog.json` binds a printed line to a stable concept. Only an explicit copy may repeat a
concept. Load supplied amounts first. A formula can then use any input, including a penalty
printed later on line 38, but only earlier calculated rows. From 2025 line 15 uses the repeated
AGI on 11b. Rules cannot form cycles or evaluate arbitrary code.

A layout can include shared sections of printed lines and rules, override a shared rule or
add a subtotal of its own. A schedule's layout can name its own transfer when the edition
moves the line that Form 1040 takes. To add an edition, define its layout and edition in `catalog.json`,
transcribe its lines and meanings in `check.mjs` and derive a vector from the published form.
The historical fixtures in `historical-tests.mjs` include a 2021 line 12c subtotal.
A made-up 2027 example exercises lines that move and a new subtotal in all three
languages. It is not a published form and does not enable that year in the catalog.

Schema 6 lets a caller supply a total that the catalog lists under `suppliedTotals`. Only line 1z
is listed, in editions that itemize wages. Supply `wages` when lines 1a–1h aren't available. Those lines stay `unknown`. Supplying
the total together with any known part, even zero, yields `unexpected_input`, because the part
would count twice. The compiler rejects earlier versions. All numeric keys refer to printed
amount boxes. Identifiers, checkboxes, signatures and payment instructions are outside scope.

| Printed amount (2023–2026) | Dependency or calculation |
| --- | --- |
| 1z | Add 1a–1h or use a supplied total. Exclude the combat pay election on 1i |
| 2–7 | Supply the individual amounts. Exempt interest, qualified dividends and gross distributions are shown separately and do not enter line 9 a second time |
| 8 | Schedule 1 line 10 or supplied additional income |
| 9 | Sum completed lines 1z, 2b, 3b, 4b, 5b, 6b, 7 (7a from 2025) and 8 |
| 10 | Schedule 1 line 26 or supplied adjustments |
| 11 or 11a | Line 9 less line 10 |
| 11b from 2025 | Copy 11a, retain both observations when comparing |
| 12 or 12e | Supplied standard or itemized deduction. Checkboxes 12a–d are outside the arithmetic |
| 12f in 2026 | Supplied charitable deduction for a return that does not itemize |
| 13, 13a in 2025, 13b in 2026 | Supplied qualified business income deduction |
| 13b in 2025, 13a in 2026 | Schedule 1-A total or supplied additional deductions |
| 14 | Add the deduction inputs for this edition |
| 15 | Subtract 14 from AGI with a floor of zero |
| 16–18 | Supply 16 and Schedule 2 line 3 on 17. Add them on 18 |
| 19–22 | Add credits 19 and 20 on 21. Subtract 21 from 18 with a floor of zero |
| 23–24 | Add other taxes from Schedule 2 line 21 to line 22. In 2026 the total is on 24a |
| 24b–24c in 2026 | Add the supplied Form 1062 installment on 24b to 24a |
| 25d | Add withholding on 25a–25c |
| 26 | Estimated payments including the amount applied from the previous year |
| 27–32 | Sum 27 (27a from 2025), 28, 29 and 31. From 2025 include the refundable adoption credit on 30. In 2026 the sum is on 32a |
| 32b–32c in 2026 | Subtract the supplied Schedule 3-A amount on 32b from 32a |
| 33 | Add 25d, 26 and 32 (32c for 2026) |
| 34 | Payments less total tax (24c for 2026), floored at zero before any penalty |
| 35a | Refund the remainder after reducing 34 by penalty 38, flooring at zero, then deducting election 36 |
| 36 | Requested carry to next year after the penalty |
| 37 | Tax plus penalty less payments, floored at zero |
| 38 | Supplied estimated tax penalty. A cleared cell is unresolved |

See the [source inventory](../../SOURCES.md#experimental-form-1040-inventory).
An input line rejects negative cents unless the catalog leaves it out of `nonnegative`. On Form 1040
only 6a, 7 (7a from 2025) and 8 can be negative. If the election exceeds the available amount,
35a reports `invalid_allocation` and preserves the requested amount on 36. The amount owed
remains independent of the election. The pilot represents no refund and no balance as
numeric zero. It does not decide which zeroes to suppress when printing.

## Linking schedules

Choose any subset supported for the year. When a schedule is absent, supply its 1040
amounts directly if known. When attached, its computed totals replace those inputs.
Each form shares the same map of completed cents inputs. For example, the following
calls show a standalone 1040 and a partially populated return with two schedules.

```ts
evaluate(2025, '2025', { additional_income: 1000, adjustments: 500 })
evaluate(2025, '2025', { business_income: 400, alternative_minimum_tax: 100 }, [
  ['schedule_1', 2025, '2025'],
  ['schedule_2', 2025, '2025'],
])
```

PHP accepts the same optional fourth argument. Rust takes an iterable of
`(form, year, revision)` tuples. The single-schedule calls remain valid, including
`Some(("schedule_1", 2025, "2025"))` or `None` in Rust. Duplicate, unknown or
mismatched attachments yield `unsupported_edition`. Overriding a linked total yields
`unexpected_input`. Missing inputs stay unknown. Use `blank` only for a confirmed blank.

| Schedule identifier | Transfers |
| --- | --- |
| `schedule_1` | 10 → 1040 line 8, 26 → line 10 |
| `schedule_1a` | 1040 line 11b → 1. Then 38 → 1040 line 13b in 2025, 44 → line 13a in 2026 |
| `schedule_2` | 3 → 1040 line 17 before credits, 21 → line 23 after credits |
| `schedule_3` | 8 → 1040 line 20, 15 → line 31 |

The compiler matches the source and destination concepts, then checks the complete
dependency graph for cycles. Calculation order follows the graph. Results stay in
catalog order with one block per attached schedule followed by Form 1040, even when
the caller requests the schedules in a different order. The pilot precomputes all 48
combinations across the four editions and shares identical rows. This approach grows
exponentially with independently selectable forms. Revisit it before broadening coverage.

**Schedule 1-A requires completed worksheet inputs.** AGI flows into line 1, updates
modified AGI, its four copies and the differences from supplied thresholds. Changes
to income or eligibility require a fresh review of tip amounts, caps, thresholds,
reductions and senior shares. The spreadsheet does not recalculate those inputs.
For 2025 the pilot uses column (iii) for line 22 and omits the nonmonetary counts on 11, 19 and 28.
In 2026 it uses the last column of each table, on 4, 6, 16, 18 and 28, adds the rows and omits the
counts on 13, 25 and 34.

Schedule 2 excludes the installment on 20 (12 for 2026) from the tax total. The 2026 form groups Part II
into income taxes on 15 and employment and other taxes on 20. It splits the Form 5329 tax between 5 and 18
and the Form 8959 tax between 11 and 17b, so those amounts have concepts of their own. Line 19 is reserved in
2023 and line 10 in 2025. Schedule 3 uses the completed credit on 6l and distinguishes
the 2023 elective payment from the net amount reported from 2024 onward on 13c. Line 5b is reserved in 2026
and 13e is new.

| Schedule 1 line | Calculation over printed amounts | Form 1040 destination |
| --- | --- | --- |
| 9 | Sum listed 8a–8z entries. Editions from 2024 include 8v | Used by 10 |
| 10 | Sum 1, 2a, 3–7 and 9 | 8 |
| 25 | Sum 24a–24k and 24z | Used by 26 |
| 26 | Sum 11–18, 19a, 20, 21, 23 and 25 | 10 |

Supply 8a, 8d and 8s as signed, nonpositive cents. The pilot rejects positive entries
before rounding. Lines 3–6, 8p and 8z can have either sign. On Schedule 2 only 17z (13z for 2026) can be
negative, for a Form 8978 adjustment. On Schedule 1-A only the addbacks on 2a–2d accept a negative amount.
Schedule 3 has no negative inputs. These limits apply to supplied amounts, not to linked totals. It excludes reserved line 22, unnumbered amounts such as the 1099-K
information box and unemployment repayment detail, and calculations on underlying forms.
The caller supplies the completed amount for line 7.

The result keeps `schedule_1:10` distinct from `10` on Form 1040. Each transferred
amount appears under the same concept on both forms. Each runtime's `compare` uses whole
dollars and returns `match`, `difference` or `review` for a single reading. The TypeScript
reconciliation example also flags conflicts across multiple observations of a concept.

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

The independent inventory and synthetic expected values live in `check.mjs`, `vectors.json`
and `schedule-vectors.json`, plus the `schedule-*-tests.mjs` modules. Linked fixtures start each listed schedule input at zero
unless the example omits it or marks the entire schedule missing.
One example per schedule and year puts an amount on every line, so a line missing from a total fails the check.
The synthetic examples start from explicit zero inputs listed in the fixture. Each expected
line omitted from an example is asserted to be zero. Neither convention applies at runtime.
A negative control changes AGI subtraction to addition in a temporary catalog. The independently
derived example must catch that change even though the altered rule is syntactically valid.
This is a separate contract from the package's account scenarios and conformance vectors.

## Review questions

- Can the same concept and copy semantics represent later editions without coupling identifiers to printed positions?
- Should an `inapplicable` line also count as zero? Only `blank` does in this pilot.
- Should a future catalog ship separately? Keep schema versions independent of form revisions and require a source review for each supported edition before expanding coverage.
