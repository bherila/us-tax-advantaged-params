import assert from "node:assert/strict";

const statuses = ["hoh", "mfj", "mfs", "single"];

function dollars(value, label) {
  assert(Number.isSafeInteger(value) && value > 0, `${label} must be positive whole dollars`);
}

function checkBands(bands, label) {
  assert(Array.isArray(bands) && bands.length > 0, `${label} requires a rate schedule`);
  let previous = 0;
  let previousRate = -1;
  for (const [i, band] of bands.entries()) {
    assert(Array.isArray(band) && band.length === 2, `${label}[${i}] needs a ceiling and a rate`);
    const [ceiling, rate] = band;
    if (i === bands.length - 1) {
      assert.equal(ceiling, null, `${label} must end with an unbounded band`);
    } else {
      dollars(ceiling, `${label}[${i}] ceiling`);
      assert(ceiling > previous, `${label} ceilings must increase`);
      previous = ceiling;
    }
    assert(Number.isInteger(rate) && rate > previousRate && rate <= 10_000,
      `${label} rates must increase in whole basis points`);
    previousRate = rate;
  }
}

export function validateIncome(data) {
  assert.equal(data.schemaVersion, 1);
  const referenced = new Set();
  for (const [id, source] of Object.entries(data.sources)) {
    assert(id.trim() && typeof source.title === "string" && source.title.trim(), "Missing federal source ID or title");
    assert(typeof source.authority === "string" && source.authority.trim(), `Missing authority for ${id}`);
    assert.equal(new URL(source.url).protocol, "https:", `Expected HTTPS source for ${id}`);
  }

  const years = Object.keys(data.years);
  assert(years.length >= 15, "Federal standard deductions must cover 2013–2027");
  for (const [i, year] of years.entries()) {
    assert.equal(year, String(2013 + i), "Federal tax years must run consecutively from 2013");
    const row = data.years[year];
    assert(Array.isArray(row.sources) && row.sources.length > 0, `${year} needs source IDs`);
    assert.equal(new Set(row.sources).size, row.sources.length, `${year} repeats a source`);
    for (const id of row.sources) {
      assert(typeof id === "string" && Object.hasOwn(data.sources, id), `${year} unknown source ${id}`);
      referenced.add(id);
    }
    const hasRates = Number(year) >= 2018;
    const tables = hasRates ? ["gains", "ordinary", "standard"] : ["standard"];
    assert.deepEqual(Object.keys(row).sort(), [...tables, "sources"].sort(), `Unexpected table set for ${year}`);
    for (const table of tables) {
      assert.deepEqual(Object.keys(row[table]).sort(), statuses, `${year} ${table} filing statuses`);
    }
    for (const status of statuses) {
      const label = `${year} ${status}`;
      dollars(row.standard[status], `${label} standard deduction`);
      if (!hasRates) continue;
      checkBands(row.ordinary[status], `${label} ordinary`);
      const gains = row.gains[status];
      assert(Array.isArray(gains) && gains.length === 2, `${label} needs both maximum gains amounts`);
      dollars(gains[0], `${label} maximum zero-rate amount`);
      dollars(gains[1], `${label} maximum 15% amount`);
      assert(gains[1] > gains[0], `${label} capital gains ceilings must increase`);
    }
  }
  assert.equal(referenced.size, Object.keys(data.sources).length, "Unreferenced federal income source");

  // Pin transitions where substituting another year's or filing status's row is hard to spot.
  assert.equal(data.years[2013].standard.hoh, 8950, "Rev. Proc. 2013-15 § 2.07(1)");
  assert.deepEqual(data.years[2018].gains.mfs, [77200 / 2, 479000 / 2], "Pub. L. 115-97 § 11001(a)");
  assert.equal(data.years[2025].standard.mfj, 31500, "Rev. Proc. 2025-32 § 3.01 supersedes 2024-40 § 2.15(1)");
  assert.deepEqual(data.years[2026].ordinary.hoh[3], [201750, 2400], "Rev. Proc. 2025-32 § 4.01 Table 2");
  assert.deepEqual(data.years[2026].ordinary.single[3], [201775, 2400], "Rev. Proc. 2025-32 § 4.01 Table 3");
  assert.deepEqual(data.years[2027].gains.hoh, [68350, 598400], "Rev. Proc. 2026-35 § 3.03");
}
