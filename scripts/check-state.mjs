import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { stateData } from "./lib/state.mjs";

const expected = await stateData();
// Source checks independent of the generator. Rates are millionths, subtract amounts in cents.
const { CA, CO, IL, NJ, NY } = expected.INCOME;
assert.deepEqual(CA[2026].brackets.head.at(-1), [1044771, 123000]); // Schedule Z
assert.equal(CA[2027], undefined);
assert.deepEqual(CO[2026].brackets, [[0, 44000]]);
assert.deepEqual(CO[2027].brackets[2], [100000, 44000]); // Guide, Part 2
assert.deepEqual(CO[2026].deductionAddback, [300000, 1000, 2000]); // Part 3
assert.deepEqual(CO[2027].educationLimit, [29400, 44000]);
assert.equal(IL[2026].exemptions[0], 2925);
assert.equal(IL[2027].basis, "withholding");
assert.equal(IL[2027].exemptions[0], 3025);
assert.equal(NJ[2026].jointSubtractCents[3], 115450); // Schedule B
assert.equal(NJ[2027], undefined);
assert.equal(NY[2027].printedBases.single[4], 4110); // Tax Law §601(c)(1)(viii)
assert.equal(NY[2026].printedBases.single[4], 4191);
const require = createRequire(import.meta.url);
for (const module of [await import("us-tax-advantaged-params/state"), require("us-tax-advantaged-params/state")]) {
  assert.deepEqual({ ...module }, expected);
}
const php = execFileSync("php", ["-r", String.raw`
  require "php/src/StateTables.php";
  echo json_encode((new ReflectionClass(USTaxAdvantagedParams\StateTables::class))->getConstants(), JSON_THROW_ON_ERROR);
`], { encoding: "utf8" });
assert.deepEqual(JSON.parse(php), expected);
console.log("State table exports match the source data (PHP, ESM, CommonJS).");
