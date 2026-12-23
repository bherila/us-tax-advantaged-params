import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { validateIncome } from "./validate-federal-income.mjs";
import { validateRetirement } from "./validate-federal-retirement.mjs";

function validateRates(rates) {
  const { socialSecurity: ss, niit, senior } = rates;
  for (const source of [rates.gainsSource, ss.source, niit.source, senior.source]) {
    assert.ok(Object.hasOwn(rates.sources, source));
  }
  // IRC 1(h)(1), 86(a)-(c), 1411(b), 151(d)(5)(C). No projections.
  assert.deepEqual(rates.gainsBps, [0, 1500, 2000]);
  assert.deepEqual([ss.provisionalBps, ss.inclusionBps], [5000, [5000, 8500]]);
  assert.deepEqual([ss.individual, ss.joint, ss.separateLivedTogether], [[25000, 34000], [32000, 44000], [0, 0]]);
  assert.deepEqual([niit.rateBps, niit.individual, niit.jointOrSurviving, niit.separate], [380, 200000, 250000, 125000]);
  assert.deepEqual([senior.firstYear, senior.lastYear, senior.minimumAge], [2025, 2028, 65]);
  assert.deepEqual([senior.perPerson, senior.phaseoutBps, senior.individual, senior.joint], [6000, 600, 75000, 150000]);
}

export async function federalData() {
  const digest = createHash("sha256");
  const tables = {};
  for (const [name, validate] of Object.entries({ income: validateIncome, retirement: validateRetirement, rates: validateRates })) {
    const file = new URL("../../data/federal-" + name + ".json", import.meta.url);
    const raw = await readFile(file, "utf8");
    const data = JSON.parse(raw);
    // A duplicate key cannot survive the round trip. Never auto-rewrite ambiguous input.
    assert.ok(JSON.stringify(data, null, 2) + "\n" === raw, file.pathname + ": duplicate key or noncanonical JSON");
    assert.equal(data.schemaVersion, 1);
    for (const source of Object.values(data.sources)) {
      assert.ok(source.title && source.authority && new URL(source.url).protocol === "https:");
    }
    validate(data);
    digest.update(raw);
    tables[name.toUpperCase()] = data;
  }
  return { ...tables, SHA256: digest.digest("hex") };
}
