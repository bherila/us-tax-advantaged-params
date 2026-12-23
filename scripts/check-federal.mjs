import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { federalData } from "./lib/federal.mjs";

const expected = await federalData();
expected.MEDICARE_YEAR = Math.max(...Object.keys(expected.RETIREMENT.medicare).map(Number));
const require = createRequire(import.meta.url);
for (const module of [await import("us-tax-advantaged-params/federal"), require("us-tax-advantaged-params/federal")]) {
  assert.deepEqual({ ...module }, expected);
}
const php = execFileSync("php", ["-r", String.raw`
  require "php/src/FederalTables.php";
  echo json_encode((new ReflectionClass(USTaxAdvantagedParams\FederalTables::class))->getConstants(), JSON_THROW_ON_ERROR);
`], { encoding: "utf8" });
assert.deepEqual(JSON.parse(php), expected);
console.log("Federal table exports match the source data (PHP, ESM, CommonJS).");
