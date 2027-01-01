import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { penaltyData } from "./lib/penalty.mjs";

const expected = await penaltyData();
const { INTEREST, ESTIMATED_TAX, LATE_PAYMENT, LATE_FILING } = expected;
const rate = (code, date, kind = code === "CO" ? "regular" : "underpayment") => INTEREST[code][kind].periods.find(([from, through]) => from <= date && date <= through)?.[2];

// Source checks independent of the generator: rates in basis points on a date each authority names.
assert.equal(rate("US", "2026-05-01"), 600); // IRS quarterly rates, second quarter of 2026
assert.equal(rate("US", "2027-04-01"), undefined); // not published
assert.equal(rate("CA", "2025-06-30"), 800); // FTB rate page
assert.equal(rate("CA", "2025-07-01"), 700);
assert.equal(rate("IL", "2022-07-01"), 500); // IDOR rate page
assert.equal(rate("WA", "2024-04-30"), 600); // DOR rate tables
assert.equal(rate("CO", "2025-01-01"), 1200);
assert.equal(rate("CO", "2025-01-01", "discounted"), 900);

// New York: the statute's federal short-term rate plus 5.5 points, at least 7.5%. The IRS underpayment rate is that
// same short-term rate plus 3 (26 USC 6621(a)(2)), so each quarter's two published rates must agree.
for (let year = 2018; year <= 2027; year++) {
  for (const month of ["01", "04", "07", "10"]) {
    const date = `${year}-${month}-01`;
    if (rate("US", date) === undefined) continue;
    assert.equal(rate("NY", date), Math.max(750, rate("US", date) + 250), date);
  }
}

// Colorado: the discounted rate waives the three points over prime (C.R.S. 39-21-109(1.5)).
for (let year = 2018; year <= 2027; year++) {
  assert.equal(rate("CO", `${year}-01-01`) - rate("CO", `${year}-01-01`, "discounted"), 300);
}

// New Jersey: TB-21(R) lists prime, and the assessed rate is prime plus three.
for (const [date, prime] of [["2018-01-01", 425], ["2020-04-01", 325], ["2022-07-01", 475], ["2022-10-01", 625], ["2023-07-01", 825], ["2024-01-01", 850], ["2026-01-01", 700], ["2027-01-01", 700]]) {
  assert.equal(rate("NJ", date), prime + 300, date);
}
// NJ-2210 option 1's multipliers are option 2's printed annual rates over each period's months (2, 3, 4 and 3), rounded
// to a tenth of a percent, and every printed rate is one TB-21(R) assessed in that period.
for (const [year, { rateBps, multiplierBps }] of Object.entries(ESTIMATED_TAX.NJ.editions)) {
  const next = Number(year) + 1;
  const ends = [`${year}-04-16`, `${year}-06-16`, `${year}-09-16`, `${next}-01-16`, `${next}-04-15`];
  [2, 3, 4, 3].forEach((months, index) => {
    assert.equal(Math.round(rateBps[index] * months / 120) * 10, multiplierBps[index], `NJ-2210 ${year} quarter ${index + 1}`);
    assert.ok(INTEREST.NJ.underpayment.periods.some(([from, through, bps]) =>
      bps === rateBps[index] && from <= ends[index + 1] && through >= ends[index]), `NJ-2210 ${year} rate ${index + 1}`);
  });
}

// IT-2105.9 full-period factors: days over 365 or 366 to four places, times the rate, to five places, neither rounded
// ("do not round off in either calculation"), added over the periods at each rate and each calendar year.
const day = text => Date.parse(text + "T00:00:00Z") / 86400000;
for (const [year, edition] of Object.entries(ESTIMATED_TAX.NY.editions)) {
  const next = Number(year) + 1;
  const ends = [`${year}-04-15`, `${year}-06-15`, `${year}-09-15`, `${next}-01-15`, `${next}-04-15`];
  edition.fullPeriodFactors.forEach((factor, index) => {
    const pieces = new Map();
    for (let at = day(ends[index]) + 1; at <= day(ends[index + 1]); at++) {
      const date = new Date(at * 86400000).toISOString().slice(0, 10);
      const quarter = date >= `${next}-04-01` ? `${next}-03-31` : date; // the form keeps January's rate through April 15
      const key = date.slice(0, 4) + ":" + rate("NY", quarter);
      pieces.set(key, (pieces.get(key) ?? 0) + 1);
    }
    let sum = 0;
    for (const [key, days] of pieces) {
      const [calendarYear, bps] = key.split(":").map(Number);
      const length = calendarYear % 4 === 0 ? 366 : 365;
      sum += Math.floor(Math.floor(days * 10000 / length) * bps / 1000);
    }
    // The 2021 form works its third period, all at one rate, as a single 122 days, so it isn't split at December 31.
    const printed = year === "2021" && index === 2 ? sum + 1 : sum;
    assert.equal(factor, printed, `IT-2105.9 ${year} period ${index + 1}`);
  });
}

assert.equal(ESTIMATED_TAX.CO.currentYearBps, 7000); // C.R.S. 39-22-605(6)(b)(I)
assert.equal(ESTIMATED_TAX.NJ.currentYearBps, 8000); // NJ-2210 line 4a
assert.deepEqual(ESTIMATED_TAX.CA.installmentBps, [3000, 4000, 0, 3000]);
assert.deepEqual(LATE_PAYMENT.WA.monthEndBps, [900, 1900, 2900]); // RCW 82.32.090(1)
assert.equal(LATE_PAYMENT.CO.firstMonthBps + 14 * LATE_PAYMENT.CO.monthlyBps, LATE_PAYMENT.CO.maximumBps); // 12% in month 15
assert.equal(LATE_FILING.US.minimumByDueYear[2027], 535); // Rev. Proc. 2025-32, section 4.52
assert.equal(LATE_FILING.US.minimumByDueYear[2028], undefined);

const require = createRequire(import.meta.url);
for (const module of [await import("us-tax-advantaged-params/penalty"), require("us-tax-advantaged-params/penalty")]) {
  assert.deepEqual({ ...module }, expected);
}
const php = execFileSync("php", ["-r", String.raw`
  require "php/src/PenaltyTables.php";
  echo json_encode((new ReflectionClass(USTaxAdvantagedParams\PenaltyTables::class))->getConstants(), JSON_THROW_ON_ERROR);
`], { encoding: "utf8" });
assert.deepEqual(JSON.parse(php), expected);
console.log("Penalty and interest table exports match the source data (PHP, ESM, CommonJS).");
