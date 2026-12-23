import assert from "node:assert/strict";
import { createHash } from "node:crypto";

// Fingerprints of the published cells in ascending numeric age order, in
// tenths of a year separated by commas, without a trailing comma or newline.
// Table 2 was cross-checked against Pub. 590-B (2025), Appendix B, Table III.
// Table 3 uses 26 CFR 1.401(a)(9)-9(d) (2025 edition) and T.D. 9930.
function fingerprint(tenths) {
  return createHash("sha256").update(tenths.join(",")).digest("hex");
}

function ages(from, to) {
  return Array.from({ length: to - from + 1 }, (_, index) => String(from + index));
}

function validateDivisors({ uniform, joint }) {
  const owners = ages(72, 120);
  for (const table of [uniform, joint]) {
    assert.equal(table.effectiveYear, 2022, "T.D. 9930, paragraph (f)");
    assert.deepEqual(Object.keys(table.divisors), owners, "owner age coverage");
  }
  const uniformCells = [];
  const jointCells = [];
  for (const age of owners) {
    const divisor = uniform.divisors[age];
    assert.ok(Number.isSafeInteger(divisor) && divisor > 0, `uniform age ${age}`);
    uniformCells.push(divisor);
    const row = joint.divisors[age];
    const spouses = ages(20, Number(age) - 11);
    assert.deepEqual(Object.keys(row), spouses, `spouse age coverage at owner age ${age}`);
    for (const spouse of spouses) {
      const value = row[spouse];
      assert.ok(Number.isSafeInteger(value) && value >= divisor, `joint ages ${age}, ${spouse}`);
      jointCells.push(value);
    }
  }
  assert.equal(uniform.divisors[72], 274, "Table 2, age 72");
  assert.equal(uniform.divisors[120], 20, "Table 2, age 120 and over");
  assert.equal(joint.divisors[90][76], 147, "Table 3, row 90 column 76");
  assert.match(joint.sourceNote, /14\.8/, "document the discrepancy with Publication 590-B");
  assert.equal(fingerprint(uniformCells), "b528f620ca948e40c5146e2ed96fdc0da31a3952add5ddca9e8ceb7e594b9928", "Table 2 transcription");
  assert.equal(fingerprint(jointCells), "4ed047ec18837166c7338a08f50965269772004704e4ba7f6663b08da2068780", "Table 3 transcription");
}

// CMS full Part B coverage and Part D adjustment tables, November 14, 2025.
// A missing separate-filer tier is different from the unbounded top tier.
function validateMedicare(medicare) {
  assert.deepEqual(Object.keys(medicare), ["2026"], "Medicare premium years");
  const { partBCents, tiers } = medicare[2026];
  assert.equal(partBCents, 20290, "standard monthly Part B premium");
  assert.equal(tiers.length, 6);
  assert.deepEqual(tiers.map(t => t.individual), [109000, 137000, 171000, 205000, 500000, null]);
  assert.deepEqual(tiers.map(t => t.mfj), [218000, 274000, 342000, 410000, 750000, null]);
  assert.deepEqual(tiers.map(t => t.mfs), [109000, undefined, undefined, undefined, 391000, null]);
  assert.deepEqual(tiers.map(t => t.exclusive), [false, false, false, false, true, false]);
  assert.deepEqual(tiers.map(t => t.partBCents), [0, 8120, 20290, 32460, 44630, 48700]);
  assert.deepEqual(tiers.map(t => t.partDCents), [0, 1450, 3750, 6040, 8330, 9100]);
}

export function validateRetirement(data) {
  assert.equal(data.schemaVersion, 1, "federal retirement schema");
  validateDivisors(data);
  validateMedicare(data.medicare);
  const cited = new Set();
  for (const table of [data.uniform, data.joint, ...Object.values(data.medicare)]) {
    assert.ok(Array.isArray(table.sources) && table.sources.length > 0);
    assert.equal(new Set(table.sources).size, table.sources.length, "duplicate source");
    for (const id of table.sources) {
      const record = data.sources[id];
      assert.ok(record?.title?.trim() && record.authority?.trim(), `missing source ${id}`);
      assert.equal(new URL(record.url).protocol, "https:", id);
      cited.add(id);
    }
  }
  assert.deepEqual(cited, new Set(Object.keys(data.sources)), "unreferenced source");
}
