import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import USTaxAdvantagedParams, {
  AccountType,
  CalculationStatus,
  ConversionType,
  FilingStatus,
  ParameterError,
  UnsupportedTaxYearError,
} from "../src/USTaxAdvantagedParams.js";

const U = USTaxAdvantagedParams;

function account(result: ReturnType<typeof U.calculate>, id: string) {
  const found = result.accounts.find((entry) => entry.accountId === id);
  assert.ok(found, `Missing account result ${id}`);
  return found;
}

test("supports the first general IRA year through the generated year without extrapolation", () => {
  assert.deepEqual(U.supportedTaxYears(), { minimum: 1975, maximum: 2027 });
  assert.equal(U.parametersForYear(1975).ira.baseContributionLimit, 1_500);
  assert.equal(U.parametersForYear(2026).ira.baseContributionLimit, 7_500);
  assert.deepEqual(U.parametersForYear(2026).special403b15YearCatchUp, {
    annualLimit: 3_000,
    lifetimeLimit: 15_000,
    serviceLimitPerYear: 5_000,
  });
  assert.throws(() => U.parametersForYear(2028), (error: unknown) => error instanceof UnsupportedTaxYearError);
});

test("exposes the IRC 414(q), 416(i) and 25B figures from the first year each has one", () => {
  // Notice 96-55: the IRC 414(q)(1)(B) threshold "as amended by the Small
  // Business Job Protection Act of 1996, is $80,000" for 1997.
  assert.equal(U.parametersForYear(1996).highlyCompensatedEmployeeCompensation414q, null);
  assert.equal(U.parametersForYear(1997).highlyCompensatedEmployeeCompensation414q, 80_000);
  // Pub. L. 107-16 section 613 inserts the $130,000 officer threshold for years
  // beginning after December 31, 2001.
  assert.equal(U.parametersForYear(2001).keyEmployeeOfficerCompensation416i, null);
  assert.equal(U.parametersForYear(2002).keyEmployeeOfficerCompensation416i, 130_000);
  // Pub. L. 107-16 section 618 enacts IRC 25B for taxable years beginning after
  // December 31, 2001, with a fixed head-of-household column of $22,500 / $24,375 / $37,500.
  assert.equal(U.parametersForYear(2001).saversCredit25B, null);
  assert.deepEqual(U.parametersForYear(2002).saversCredit25B?.adjustedGrossIncomeLimits.headOfHousehold, {
    fiftyPercent: 22_500,
    twentyPercent: 24_375,
    tenPercent: 37_500,
  });
  // Notice 2025-67 for 2026: the HCE threshold "remains $160,000", the key
  // employee threshold "is increased from $230,000 to $235,000", and the IRC
  // 25B(b) ceilings are increased to $48,500 / $52,500 / $80,500 on a joint return,
  // $36,375 / $39,375 / $60,375 for a head of household and $24,250 / $26,250 / $40,250
  // for all other taxpayers.
  const row2026 = U.parametersForYear(2026);
  assert.equal(row2026.highlyCompensatedEmployeeCompensation414q, 160_000);
  assert.equal(row2026.keyEmployeeOfficerCompensation416i, 235_000);
  assert.deepEqual(row2026.saversCredit25B, {
    adjustedGrossIncomeLimits: {
      jointReturn: { fiftyPercent: 48_500, twentyPercent: 52_500, tenPercent: 80_500 },
      headOfHousehold: { fiftyPercent: 36_375, twentyPercent: 39_375, tenPercent: 60_375 },
      allOtherTaxpayers: { fiftyPercent: 24_250, twentyPercent: 26_250, tenPercent: 40_250 },
    },
    // IRC 25B(d)(1)(B), as rewritten by Pub. L. 119-21 section 70116(a)(1), counts
    // retirement contributions only for taxable years beginning before January 1, 2027.
    retirementPlanAndIraContributionsQualify: true,
  });
});

test("normalizes common filing-status and account aliases", () => {
  assert.equal(U.normalizeFilingStatus("S"), FilingStatus.SINGLE);
  assert.equal(U.normalizeFilingStatus("MFJ"), FilingStatus.MARRIED_FILING_JOINTLY);
  assert.equal(U.normalizeFilingStatus("HOH"), FilingStatus.HEAD_OF_HOUSEHOLD);
  assert.equal(U.normalizeAccountType("401(k)"), AccountType.TRADITIONAL_401K);
  assert.equal(U.normalizeAccountType("457b"), AccountType.GOVERNMENTAL_457B);
});

test("2026 ordinary 401(k) distinguishes employee maximum from plan-term-dependent 415(c) capacity", () => {
  const result = U.forTaxYear(2026)
    .filingStatus("S")
    .taxpayer("t", (person) => person.bornIn(1980).w2Compensation(200_000))
    .account("k", "t", "401k", (plan) => plan.employer("e").planCompensation(200_000))
    .calculate();
  const k = account(result, "k");
  assert.equal(k.statutoryMaximumAnnualContribution, 72_000);
  assert.equal(k.maximumAnnualContributionBasedOnInputs, 24_500);
  assert.equal(k.planTermDependentCapacity, 47_500);
  assert.equal(k.contributionComponents.employeePreTaxDeferral, 24_500);
  assert.equal(k.status, CalculationStatus.DETERMINATE_WITH_ASSUMPTIONS);
});

test("2026 age-60-to-63 catch-up is forced to Roth above the prior-year wage threshold", () => {
  const result = U.forTaxYear(2026)
    .filingStatus("S")
    .taxpayer("t", (person) =>
      person.bornIn(1965).w2Compensation(250_000).priorYearFicaWages("e", 150_001),
    )
    .account("k", "t", AccountType.TRADITIONAL_401K, (plan) =>
      plan
        .employer("e")
        .planCompensation(250_000)
        .permitsRothContributions()
        .permitsRothCatchUp(),
    )
    .calculate();
  const k = account(result, "k");
  assert.equal(k.contributionComponents.employeePreTaxDeferral, 24_500);
  assert.equal(k.contributionComponents.employeeRothCatchUp, 11_250);
  assert.equal(k.contributionComponents.employeePreTaxCatchUp, 0);
  assert.equal(k.maximumAnnualContributionBasedOnInputs, 35_750);
});

test("high-wage participant receives no catch-up when supplied plan terms omit Roth catch-up", () => {
  const result = U.forTaxYear(2026)
    .taxpayer("t", (person) =>
      person.bornIn(1965).w2Compensation(250_000).priorYearFicaWages("e", 200_000),
    )
    .account("k", "t", "401k", (plan) => plan.employer("e").planCompensation(250_000))
    .calculate();
  const k = account(result, "k");
  assert.equal(k.contributionComponents.employeePreTaxDeferral, 24_500);
  assert.equal(k.contributionComponents.employeePreTaxCatchUp, 0);
  assert.equal(k.contributionComponents.employeeRothCatchUp, 0);
  assert.ok(k.diagnostics.some((entry) => entry.code === "HIGH_WAGE_CATCH_UP_REQUIRES_ROTH_BUT_PLAN_DOES_NOT_OFFER_IT"));
});

test("2026 Roth IRA MFJ phase-out is linear and rounded under the IRS method", () => {
  const result = U.forTaxYear(2026)
    .filingStatus("MFJ")
    .taxpayer("t", (person) =>
      person.bornIn(1980).iraCompensation(100_000).rothIraMagi(247_000).coveredByEmployerPlan(false),
    )
    .spouse("s", (person) =>
      person.bornIn(1980).iraCompensation(100_000).rothIraMagi(247_000).coveredByEmployerPlan(false),
    )
    .account("roth", "t", AccountType.ROTH_IRA)
    .calculate();
  assert.equal(account(result, "roth").contributionComponents.rothIra, 3_750);
});

test("2026 active-participant traditional IRA deduction phases out while total contribution remains available", () => {
  const result = U.forTaxYear(2026)
    .filingStatus("MFJ")
    .taxpayer("t", (person) =>
      person
        .bornIn(1980)
        .iraCompensation(100_000)
        .traditionalIraDeductionMagi(139_000)
        .coveredByEmployerPlan(true),
    )
    .spouse("s", (person) =>
      person.bornIn(1980).iraCompensation(100_000).coveredByEmployerPlan(false),
    )
    .account("ira", "t", AccountType.TRADITIONAL_IRA)
    .calculate();
  const ira = account(result, "ira");
  assert.equal(ira.contributionComponents.deductibleIra, 3_750);
  assert.equal(ira.contributionComponents.nondeductibleIra, 3_750);
  assert.equal(ira.maximumAnnualContributionBasedOnInputs, 7_500);
});

test("traditional and Roth IRAs share one owner-level contribution pool", () => {
  const result = U.forTaxYear(2026)
    .filingStatus("S")
    .taxpayer("t", (person) =>
      person
        .bornIn(1980)
        .iraCompensation(100_000)
        .rothIraMagi(158_000)
        .traditionalIraDeductionMagi(50_000)
        .coveredByEmployerPlan(false),
    )
    .account("roth", "t", AccountType.ROTH_IRA, (plan) => plan.priority(1))
    .account("traditional", "t", AccountType.TRADITIONAL_IRA, (plan) => plan.priority(2))
    .calculate();
  assert.equal(account(result, "roth").contributionComponents.rothIra, 5_000);
  assert.equal(account(result, "traditional").contributionComponents.deductibleIra, 2_500);
  assert.equal(result.totals.deductibleIraContribution + account(result, "roth").contributionComponents.rothIra, 7_500);
});

test("reports the quantified amount of an existing contribution above an account ceiling", () => {
  const result = U.calculate({
    taxYear: 2026,
    filingStatus: "S",
    persons: [{
      id: "t",
      birthYear: 1980,
      compensation: { iraCompensation: 50_000 },
      coveredByEmployerRetirementPlan: false,
      magi: { traditionalIraDeduction: 50_000, rothIra: 50_000 },
    }],
    accounts: [{
      id: "ira",
      ownerId: "t",
      type: "traditional_ira",
      existingContributions: { deductibleIra: 20_000 },
    }],
  });
  const ira = account(result, "ira");
  // IRC 219(b)(5)(A)'s 2026 $7,500 limit leaves $12,500 excessive.
  assert.equal(ira.excessContribution, 12_500);
});

test("401(k) and 457(b) employee limits are separate", () => {
  const result = U.forTaxYear(2026)
    .taxpayer("t", (person) => person.bornIn(1980).w2Compensation(200_000))
    .account("k", "t", "401k", (plan) => plan.employer("private").planCompensation(200_000))
    .account("g457", "t", "457b", (plan) =>
      plan.employer("government").includible457Compensation(200_000),
    )
    .calculate();
  assert.equal(account(result, "k").contributionComponents.employeePreTaxDeferral, 24_500);
  assert.equal(account(result, "g457").contributionComponents.employeePreTaxDeferral, 24_500);
});

test("two 401(k) plans share the owner-level 402(g) limit but retain separate employer 415(c) groups", () => {
  const result = U.forTaxYear(2026)
    .taxpayer("t", (person) => person.bornIn(1980).w2Compensation(300_000))
    .account("first", "t", "401k", (plan) => plan.employer("a").planCompensation(150_000).priority(1))
    .account("second", "t", "401k", (plan) => plan.employer("b").planCompensation(150_000).priority(2))
    .calculate();
  assert.equal(account(result, "first").contributionComponents.employeePreTaxDeferral, 24_500);
  assert.equal(account(result, "second").contributionComponents.employeePreTaxDeferral, 0);
  assert.ok(account(result, "first").sharedLimits.some((limit) => limit.legalLimit.includes("402(g)")));
});

test("mega-backdoor-capable 401(k) fills remaining 415(c) space after deferral and employer amount", () => {
  const result = U.forTaxYear(2026)
    .taxpayer("t", (person) => person.bornIn(1980).w2Compensation(200_000))
    .account("k", "t", "401k", (plan) =>
      plan
        .employer("e")
        .planCompensation(200_000)
        .expectedEmployerContribution(10_000)
        .permitsAfterTaxContributions(),
    )
    .calculate();
  const k = account(result, "k");
  assert.equal(k.contributionComponents.employeePreTaxDeferral, 24_500);
  assert.equal(k.contributionComponents.employerPreTax, 10_000);
  assert.equal(k.contributionComponents.employeeAfterTax, 37_500);
  assert.equal(k.maximumAnnualContributionBasedOnInputs, 72_000);
});

test("self-employed solo 401(k) uses the 20% equivalent employer rate and can fill after-tax space", () => {
  const result = U.forTaxYear(2026)
    .taxpayer("t", (person) => person.bornIn(1980).selfEmploymentNetEarnings(200_000))
    .account("solo", "t", AccountType.SOLO_401K, (plan) =>
      plan.selfEmployedOwner(200_000).planCompensation(200_000).permitsAfterTaxContributions(),
    )
    .calculate();
  const solo = account(result, "solo");
  assert.equal(solo.contributionComponents.employeePreTaxDeferral, 24_500);
  assert.equal(solo.contributionComponents.employerPreTax, 40_000);
  assert.equal(solo.contributionComponents.employeeAfterTax, 7_500);
  assert.equal(solo.maximumAnnualContributionBasedOnInputs, 72_000);
});

test("self-employed SEP maximum uses the reduced 20% net-earnings rate", () => {
  const result = U.forTaxYear(2026)
    .taxpayer("t", (person) => person.bornIn(1980).selfEmploymentNetEarnings(200_000))
    .account("sep", "t", AccountType.SEP_IRA, (plan) =>
      plan.selfEmployedOwner(200_000).planCompensation(200_000),
    )
    .calculate();
  assert.equal(account(result, "sep").contributionComponents.employerPreTax, 40_000);
});

test("403(b) 15-year catch-up is applied after the ordinary 402(g) amount and before age catch-up", () => {
  const result = U.forTaxYear(2026)
    .taxpayer("t", (person) => person.bornIn(1980).w2Compensation(200_000))
    .account("b", "t", "403b", (plan) =>
      plan
        .employer("school")
        .planCompensation(200_000)
        .special403bCatchUp({
          eligible: true,
          yearsOfService: 15,
          priorElectiveDeferrals: 20_000,
          priorSpecialCatchUpUsed: 0,
        }),
    )
    .calculate();
  const b = account(result, "b");
  assert.equal(b.contributionComponents.employeePreTaxDeferral, 24_500);
  assert.equal(b.contributionComponents.special403bCatchUp, 3_000);
});

test("457(b) last-three-years catch-up is selected when larger than the age catch-up", () => {
  const result = U.forTaxYear(2026)
    .taxpayer("t", (person) =>
      person.bornIn(1970).w2Compensation(150_000).priorYearFicaWages("gov", 100_000),
    )
    .account("g457", "t", AccountType.GOVERNMENTAL_457B, (plan) =>
      plan
        .employer("gov")
        .includible457Compensation(150_000)
        .special457CatchUp({ eligible: true, unusedDeferralsFromPriorYears: 30_000 }),
    )
    .calculate();
  const g457 = account(result, "g457");
  assert.equal(g457.contributionComponents.employeePreTaxDeferral, 24_500);
  assert.equal(g457.contributionComponents.special457CatchUp, 24_500);
  assert.equal(g457.maximumAnnualContributionBasedOnInputs, 49_000);
});

test("1994 employer-plan limits use historical 402(g), 415(c), and compensation-fraction values", () => {
  const result = U.forTaxYear(1994)
    .taxpayer("t", (person) => person.bornIn(1960).w2Compensation(100_000))
    .account("k", "t", "401k", (plan) => plan.employer("e").planCompensation(100_000))
    .calculate();
  const k = account(result, "k");
  assert.equal(k.contributionComponents.employeePreTaxDeferral, 9_240);
  assert.equal(k.statutoryMaximumAnnualContribution, 25_000);
});

test("pre-1987 401(k) maximum is explicitly indeterminate rather than invented", () => {
  const result = U.forTaxYear(1985)
    .taxpayer("t", (person) => person.bornIn(1950).w2Compensation(100_000))
    .account("k", "t", "401k", (plan) => plan.employer("e").planCompensation(100_000))
    .calculate();
  const k = account(result, "k");
  assert.equal(k.status, CalculationStatus.INDETERMINATE);
  assert.equal(k.statutoryMaximumAnnualContribution, null);
});

test("1981 active employer-plan participant is ineligible for the modeled IRA contribution", () => {
  const result = U.forTaxYear(1981)
    .taxpayer("t", (person) =>
      person.bornIn(1950).iraCompensation(20_000).coveredByEmployerPlan(true),
    )
    .account("ira", "t", AccountType.TRADITIONAL_IRA)
    .calculate();
  assert.equal(account(result, "ira").maximumAnnualContributionBasedOnInputs, 0);
  assert.equal(account(result, "ira").status, CalculationStatus.INELIGIBLE);
});

test("1982 one-earner spousal IRA allows $2,000 to the spousal account when the worker contributes nothing", () => {
  // IRC 219(c)(2) (ERTA 1981): the spousal deduction is min(2250, compensation)
  // minus the working spouse's own-IRA deduction, and never more than 2000 to
  // the spousal account. With no own-IRA contribution the subtraction is zero.
  const result = U.forTaxYear(1982)
    .filingStatus("MFJ")
    .taxpayer("t", (person) =>
      person.bornIn(1950).iraCompensation(20_000).coveredByEmployerPlan(true),
    )
    .spouse("s", (person) =>
      person.bornIn(1950).iraCompensation(0).coveredByEmployerPlan(false),
    )
    .account("spouse-ira", "s", AccountType.TRADITIONAL_IRA)
    .calculate();
  assert.equal(account(result, "spouse-ira").contributionComponents.deductibleIra, 2_000);
});

test("1982 one-earner spousal IRA is limited to the $2,250 household residue after the worker's own $2,000", () => {
  const result = U.forTaxYear(1982)
    .filingStatus("MFJ")
    .taxpayer("t", (person) =>
      person.bornIn(1950).iraCompensation(20_000).coveredByEmployerPlan(true),
    )
    .spouse("s", (person) =>
      person.bornIn(1950).iraCompensation(0).coveredByEmployerPlan(false),
    )
    .account("own-ira", "t", AccountType.TRADITIONAL_IRA, (a) =>
      a.existing({ deductibleIra: 2_000 }),
    )
    .account("spouse-ira", "s", AccountType.TRADITIONAL_IRA)
    .calculate();
  assert.equal(account(result, "spouse-ira").maximumAnnualContributionBasedOnInputs, 250);
});

test("pre-2020 traditional IRA age-70½ restriction is enforced", () => {
  const result = U.forTaxYear(2019)
    .taxpayer("t", (person) =>
      person.bornOn("1948-01-01").iraCompensation(100_000).coveredByEmployerPlan(false),
    )
    .account("ira", "t", AccountType.TRADITIONAL_IRA)
    .calculate();
  assert.equal(account(result, "ira").status, CalculationStatus.INELIGIBLE);
  assert.equal(account(result, "ira").maximumAnnualContributionBasedOnInputs, 0);
});

test("IRA-to-Roth conversion applies aggregate Form 8606 pro-rata basis and does not consume contribution limits", () => {
  const result = U.forTaxYear(2026)
    .taxpayer("t", (person) =>
      person
        .bornIn(1980)
        .aggregateTraditionalSepSimpleIraBasis(20_000)
        .yearEndTraditionalSepSimpleIraValue(80_000)
        .otherTraditionalSepSimpleIraDistributions(0),
    )
    .conversion("c", "t", ConversionType.IRA_TO_ROTH_IRA, 20_000)
    .calculate();
  const conversion = result.conversions[0];
  assert.equal(conversion.nontaxableBasisAmount, 4_000);
  assert.equal(conversion.taxableAmount, 16_000);
  assert.equal(conversion.consumesAnnualContributionLimit, false);
});

test("in-plan Roth rollover reports only the pre-tax portion as taxable", () => {
  const result = U.forTaxYear(2026)
    .taxpayer("t", (person) => person.bornIn(1980).w2Compensation(100_000))
    .account("k", "t", "401k", (plan) =>
      plan.employer("e").planCompensation(100_000).permitsInPlanRothRollover(),
    )
    .conversion("c", "t", ConversionType.IN_PLAN_ROTH_ROLLOVER, 50_000, (conversion) =>
      conversion.sourceAccount("k").afterTaxBasis(10_000),
    )
    .calculate();
  assert.equal(result.conversions[0].taxableAmount, 40_000);
  assert.equal(result.conversions[0].nontaxableBasisAmount, 10_000);
});

test("defined-benefit and cash-balance contributions remain actuarially indeterminate", () => {
  const result = U.forTaxYear(2026)
    .taxpayer("t", (person) => person.bornIn(1980).w2Compensation(200_000))
    .account("cb", "t", AccountType.CASH_BALANCE_PLAN, (plan) => plan.employer("e"))
    .calculate();
  assert.equal(account(result, "cb").statutoryMaximumAnnualContribution, null);
  assert.equal(account(result, "cb").status, CalculationStatus.INDETERMINATE);
});

test("2026 enhanced SIMPLE limit and age-60-to-63 catch-up are both applied", () => {
  const result = U.forTaxYear(2026)
    .taxpayer("t", (person) =>
      person.bornIn(1965).w2Compensation(100_000).priorYearFicaWages("e", 100_000),
    )
    .account("simple", "t", AccountType.SIMPLE_IRA, (plan) =>
      plan
        .employer("e")
        .planCompensation(100_000)
        .simpleEnhancedLimitEligible()
        .simpleEmployerMethod("match_3_percent"),
    )
    .calculate();
  const simple = account(result, "simple");
  assert.equal(simple.contributionComponents.employeePreTaxDeferral, 18_100);
  assert.equal(simple.contributionComponents.employeePreTaxCatchUp, 5_250);
  assert.equal(simple.contributionComponents.employerPreTax, 3_000);
  assert.equal(simple.maximumAnnualContributionBasedOnInputs, 26_350);
});

test("self-employed plan deduction includes elective deferral and employer contribution but excludes IRA deductions", () => {
  const result = U.forTaxYear(2026)
    .taxpayer("t", (person) =>
      person
        .bornIn(1980)
        .selfEmploymentNetEarnings(200_000)
        .iraCompensation(200_000)
        .traditionalIraDeductionMagi(50_000)
        .coveredByEmployerPlan(false),
    )
    .account("solo", "t", AccountType.SOLO_401K, (plan) =>
      plan.selfEmployedOwner(200_000).planCompensation(200_000),
    )
    .account("ira", "t", AccountType.TRADITIONAL_IRA)
    .calculate();
  assert.equal(account(result, "solo").federalTaxEffects.selfEmployedRetirementDeduction, 64_500);
  assert.equal(account(result, "solo").federalTaxEffects.federalAgiReduction, 64_500);
  assert.equal(account(result, "ira").federalTaxEffects.selfEmployedRetirementDeduction, 0);
  assert.equal(account(result, "ira").federalTaxEffects.federalAgiReduction, 7_500);
});

test("pre-2010 MFS taxpayer living apart may convert when under the historical MAGI ceiling", () => {
  const result = U.forTaxYear(2009)
    .filingStatus(FilingStatus.MARRIED_FILING_SEPARATELY)
    .taxpayer("t", (person) =>
      person
        .bornIn(1980)
        .livedWithSpouseDuringYear(false)
        .rothConversionMagi(90_000)
        .aggregateTraditionalSepSimpleIraBasis(10_000)
        .yearEndTraditionalSepSimpleIraValue(10_000),
    )
    .conversion("c", "t", ConversionType.IRA_TO_ROTH_IRA, 10_000)
    .calculate();
  assert.equal(result.conversions[0].status, CalculationStatus.DETERMINATE);
  assert.equal(result.conversions[0].nontaxableBasisAmount, 5_000);
  assert.equal(result.conversions[0].taxableAmount, 5_000);
});

test("additional SIMPLE nonelective contribution is capped by 10% of recognized compensation", () => {
  const result = U.forTaxYear(2026)
    .taxpayer("t", (person) => person.bornIn(1980).w2Compensation(20_000))
    .account("simple", "t", AccountType.SIMPLE_IRA, (plan) =>
      plan
        .employer("e")
        .planCompensation(20_000)
        .simpleEmployerMethod("nonelective_2_percent")
        .simpleAdditionalNonelectiveContribution(5_300),
    )
    .calculate();
  const simple = account(result, "simple");
  assert.equal(simple.contributionComponents.employerPreTax, 2_400);
  assert.equal(simple.statutoryMaximumAnnualContribution, 19_600);
  assert.ok(simple.diagnostics.some((entry) => entry.code === "SIMPLE_ADDITIONAL_NONELECTIVE_CONTRIBUTION_CAPPED"));
});

test("SIMPLE IRA catch-up remains pre-tax for a high-wage participant because IRC 408(p) is excluded", () => {
  const result = U.forTaxYear(2026)
    .taxpayer("t", (person) => person.bornIn(1965).w2Compensation(100_000))
    .account("simple", "t", AccountType.SIMPLE_IRA, (plan) =>
      plan.employer("e").planCompensation(100_000).simpleEmployerMethod("match_3_percent"),
    )
    .calculate();
  const simple = account(result, "simple");
  assert.equal(simple.contributionComponents.employeePreTaxCatchUp, 5_250);
  assert.equal(simple.contributionComponents.employeeRothCatchUp, 0);
  assert.ok(!simple.diagnostics.some((entry) => entry.code.includes("ROTH_CATCH_UP")));
});

test("multiple 403(b) accounts share one owner-level 15-year catch-up pool", () => {
  const special = {
    eligible: true,
    yearsOfService: 15,
    priorElectiveDeferrals: 20_000,
    priorSpecialCatchUpUsed: 0,
  };
  const result = U.forTaxYear(2026)
    .taxpayer("t", (person) => person.bornIn(1980).w2Compensation(300_000))
    .account("first", "t", AccountType.TRADITIONAL_403B, (plan) =>
      plan.employer("school-a").planCompensation(150_000).priority(1).special403bCatchUp(special),
    )
    .account("second", "t", AccountType.TRADITIONAL_403B, (plan) =>
      plan.employer("school-b").planCompensation(150_000).priority(2).special403bCatchUp(special),
    )
    .calculate();
  assert.equal(account(result, "first").contributionComponents.special403bCatchUp, 3_000);
  assert.equal(account(result, "second").contributionComponents.special403bCatchUp, 0);
  assert.equal(
    account(result, "first").contributionComponents.special403bCatchUp +
      account(result, "second").contributionComponents.special403bCatchUp,
    3_000,
  );
});

test("Roth employer contributions are rejected before their 2023 effective year", () => {
  const result = U.forTaxYear(2022)
    .taxpayer("t", (person) => person.bornIn(1980).w2Compensation(100_000))
    .account("k", "t", AccountType.TRADITIONAL_401K, (plan) =>
      plan
        .employer("e")
        .planCompensation(100_000)
        .expectedEmployerContribution(10_000, "roth"),
    )
    .calculate();
  const k = account(result, "k");
  assert.equal(k.contributionComponents.employerRoth, 0);
  assert.equal(k.status, CalculationStatus.INDETERMINATE);
  assert.ok(k.diagnostics.some((entry) => entry.code === "ROTH_EMPLOYER_CONTRIBUTIONS_NOT_AVAILABLE_FOR_YEAR"));
});

test("multiple IRA conversions allocate aggregate pro-rata basis without penny over-allocation", () => {
  const result = U.forTaxYear(2026)
    .taxpayer("t", (person) =>
      person
        .bornIn(1980)
        .aggregateTraditionalSepSimpleIraBasis(1)
        .yearEndTraditionalSepSimpleIraValue(147),
    )
    .conversion("c1", "t", ConversionType.IRA_TO_ROTH_IRA, 1)
    .conversion("c2", "t", ConversionType.IRA_TO_ROTH_IRA, 1)
    .conversion("c3", "t", ConversionType.IRA_TO_ROTH_IRA, 1)
    .calculate();
  assert.deepEqual(result.conversions.map((entry) => entry.nontaxableBasisAmount), [0.01, 0.01, 0]);
  assert.equal(
    result.conversions.reduce((sum, entry) => sum + (entry.nontaxableBasisAmount ?? 0), 0),
    0.02,
  );
});

test("duplicate taxpayer or spouse roles are rejected", () => {
  assert.throws(
    () =>
      U.calculate({
        taxYear: 2026,
        filingStatus: "MFJ",
        persons: [
          { id: "t1", role: "taxpayer", birthYear: 1980 },
          { id: "t2", role: "taxpayer", birthYear: 1981 },
        ],
        accounts: [],
      }),
    (error: unknown) => error instanceof ParameterError && error.code === "DUPLICATE_PERSON_ROLE",
  );
});

test("ambiguous M alias is accepted but produces a diagnostic", () => {
  const result = U.forTaxYear(2026)
    .filingStatus("M")
    .taxpayer("t", (person) => person.bornIn(1980))
    .spouse("s", (person) => person.bornIn(1980))
    .calculate();
  assert.equal(result.filingStatus, FilingStatus.MARRIED_FILING_JOINTLY);
  assert.ok(result.diagnostics.some((entry) => entry.code === "AMBIGUOUS_M_ALIAS_ASSUMED_MFJ"));
});

test("1997 common-law SEP applies the 401(a)(17) compensation ceiling before the 15% rate", () => {
  const result = U.forTaxYear(1997)
    .taxpayer("t", (person) => person.bornIn(1960).w2Compensation(500_000))
    .account("sep", "t", AccountType.SEP_IRA, (plan) =>
      plan.employer("e").planCompensation(500_000),
    )
    .calculate();
  const sep = account(result, "sep");
  assert.equal(sep.statutoryMaximumAnnualContribution, 24_000);
  assert.equal(sep.contributionComponents.employerPreTax, 24_000);
});

test("1997 employer nonelective formula applies the 401(a)(17) compensation ceiling", () => {
  const result = U.forTaxYear(1997)
    .taxpayer("t", (person) => person.bornIn(1960).w2Compensation(500_000))
    .account("profit-sharing", "t", AccountType.PROFIT_SHARING_PLAN, (plan) =>
      plan.employer("e").planCompensation(500_000).employerNonelective(0.15),
    )
    .calculate();
  const plan = account(result, "profit-sharing");
  assert.equal(plan.statutoryMaximumAnnualContribution, 30_000);
  assert.equal(plan.contributionComponents.employerPreTax, 24_000);
});

test("1997 employer match uses recognized compensation without capping employee elective deferrals", () => {
  const result = U.forTaxYear(1997)
    .taxpayer("t", (person) => person.bornIn(1960).w2Compensation(500_000))
    .account("k", "t", AccountType.TRADITIONAL_401K, (plan) =>
      plan.employer("e").planCompensation(500_000).employerMatch(1, 0.01),
    )
    .calculate();
  const k = account(result, "k");
  assert.equal(k.contributionComponents.employeePreTaxDeferral, 9_500);
  assert.equal(k.contributionComponents.employerPreTax, 1_600);
});

test("1997 self-employed SEP applies both the reduced-rate and recognized-compensation worksheet ceilings", () => {
  const result = U.forTaxYear(1997)
    .taxpayer("t", (person) => person.bornIn(1960).selfEmploymentNetEarnings(500_000))
    .account("sep", "t", AccountType.SEP_IRA, (plan) =>
      plan.employer("sole-proprietor").selfEmployedOwner(500_000).planCompensation(500_000),
    )
    .calculate();
  const sep = account(result, "sep");
  assert.equal(sep.statutoryMaximumAnnualContribution, 24_000);
  assert.equal(sep.contributionComponents.employerPreTax, 24_000);
});

test("1997 self-employed qualified-plan formula applies both reduced-rate and recognized-compensation ceilings", () => {
  const result = U.forTaxYear(1997)
    .taxpayer("t", (person) => person.bornIn(1960).selfEmploymentNetEarnings(500_000))
    .account("profit-sharing", "t", AccountType.PROFIT_SHARING_PLAN, (plan) =>
      plan
        .employer("sole-proprietor")
        .selfEmployedOwner(500_000)
        .planCompensation(500_000),
    )
    .calculate();
  const plan = account(result, "profit-sharing");
  assert.equal(plan.statutoryMaximumAnnualContribution, 30_000);
  assert.equal(plan.contributionComponents.employerPreTax, 24_000);
});

test("exposes the 2027 IRC 223 amounts Rev. Proc. 2026-24 publishes, and no later year", () => {
  // Rev. Proc. 2026-24 section 3.01: $4,500 self-only and $9,000 family under
  // IRC 223(b)(2); an HDHP deductible of at least $1,750 / $3,500 and
  // out-of-pocket expenses of at most $8,700 / $17,400 under IRC 223(c)(2)(A).
  // The IRC 223(b)(3)(B) age-55 amount is the statute's unindexed $1,000.
  assert.deepEqual(U.supportedHsaTaxYears(), { minimum: 2004, maximum: 2027 });
  const row = U.hsaParametersForYear(2027);
  assert.deepEqual(row?.annualContributionLimit, { selfOnly: 4_500, family: 9_000 });
  assert.deepEqual(row?.hdhp, {
    minimumAnnualDeductible: { selfOnly: 1_750, family: 3_500 },
    maximumAnnualOutOfPocket: { selfOnly: 8_700, family: 17_400 },
  });
  assert.equal(row?.additionalContributionAmountAge55, 1_000);
  assert.ok(U.hsaSourceMetadata().some((source) => source.id === "irs-rev-proc-2026-24"));
  assert.equal(U.hsaParametersForYear(2028), null);
  // The scenario range is the retirement table's, which also ends at 2027.
  assert.throws(() => U.parametersForYear(2028), (error: unknown) => error instanceof UnsupportedTaxYearError);
});

test("exposes the IRC 125 and IRC 129 parameter table without extrapolating it", () => {
  // The table starts where IRC 129 does, not where its dollar ceiling does: a
  // year can exist with no statutory ceiling, and that is a state rather than
  // an absence. Absence now means only "the program did not exist".
  assert.deepEqual(U.supportedFsaTaxYears(), { minimum: 1982, maximum: 2027 });
  assert.equal(U.fsaParametersForYear(2026)?.healthFsa?.state, "statutory_dollar_limit");
  assert.equal(U.fsaParametersForYear(2026)?.healthFsa?.salaryReductionLimit, 3_400);
  assert.equal(U.fsaParametersForYear(2026)?.dependentCare.exclusionLimit, 7_500);
  assert.equal(U.fsaParametersForYear(2012)?.healthFsa?.state, "available_without_statutory_dollar_limit");
  assert.equal(U.fsaParametersForYear(2012)?.healthFsa?.salaryReductionLimit, null);
  assert.equal(U.fsaParametersForYear(1986)?.dependentCare.state, "available_without_statutory_dollar_limit");
  assert.equal(U.fsaParametersForYear(1986)?.dependentCare.exclusionLimit, null);
  assert.equal(U.fsaParametersForYear(1981), null);
  assert.ok(U.fsaSourceMetadata().some((source) => source.id === "pl-119-21"));
  assert.throws(() => U.fsaParametersForYear(2026.5), (error: unknown) => error instanceof ParameterError);
});

test("exposes the IRC 530, IRC 127 and IRC 529 parameter table from the statutes that set it", () => {
  // Pub. L. 104-188 section 1806(c)(1) applies IRC 529 to taxable years ending
  // after August 20, 1996. A 1996 taxable year can end on either side of that
  // date and a year lookup cannot say which, so 1996 is indeterminate; every
  // taxable year from 1997 ends after it.
  assert.deepEqual(U.supportedEducationTaxYears(), { minimum: 1996, maximum: 2027 });
  assert.equal(U.educationParametersForYear(1995), null);
  assert.equal(U.educationParametersForYear(1996)?.qualifiedTuitionProgram.state, "indeterminate");
  assert.equal(U.educationParametersForYear(1997)?.qualifiedTuitionProgram.state, "available_without_statutory_dollar_limit");
  // Pub. L. 105-34 section 213: IRC 530 applies to taxable years beginning after
  // December 31, 1997, with a $500 limit reduced from $95,000 over $15,000, or from
  // $150,000 over $10,000 on a joint return.
  assert.equal(U.educationParametersForYear(1997)?.coverdellEducationSavingsAccount.state, "unavailable");
  assert.deepEqual(U.educationParametersForYear(1998)?.coverdellEducationSavingsAccount, {
    state: "statutory_dollar_limit",
    annualContributionLimit: 500,
    contributionPhaseout: { jointReturn: [150_000, 160_000], otherReturns: [95_000, 110_000] },
  });
  // Pub. L. 107-16 section 401(a) and (b), for taxable years beginning after
  // December 31, 2001: $2,000, and a joint reduction from $190,000 over $30,000.
  assert.equal(U.educationParametersForYear(2002)?.coverdellEducationSavingsAccount.annualContributionLimit, 2_000);
  assert.deepEqual(U.educationParametersForYear(2002)?.coverdellEducationSavingsAccount.contributionPhaseout, {
    jointReturn: [190_000, 220_000],
    otherReturns: [95_000, 110_000],
  });
  // IRC 127(a)(2): $5,250.
  assert.deepEqual(U.educationParametersForYear(2026)?.educationalAssistanceProgram, {
    state: "statutory_dollar_limit",
    annualExclusionLimit: 5_250,
  });
  // IRC 529(b)(6) states no contribution limit. The IRC 529(e)(3) cap counts
  // "expenses described in subsection (c)(7)". Pub. L. 115-97 section 11032 added
  // both for distributions after 2017, with (c)(7) reaching tuition only. Pub. L.
  // 119-21 section 70413(a) rewrote (c)(7) to eight categories, tuition among
  // them, for distributions after July 4, 2025, and section 70413(b) raised the
  // cap to $20,000 for taxable years beginning after 2025. The IRC 529(c)(9)(B)
  // $10,000 and IRC 529(c)(3)(E)(ii)(II) $35,000 apply to distributions after
  // 2018 and after 2023.
  assert.deepEqual(U.educationParametersForYear(2026)?.qualifiedTuitionProgram, {
    state: "available_without_statutory_dollar_limit",
    annualContributionLimit: null,
    elementarySecondaryExpenseAnnualLimit: 20_000,
    elementarySecondaryExpenseScope: "tuition_and_other_school_expenses",
    qualifiedEducationLoanLifetimeLimit: 10_000,
    rothIraRolloverLifetimeLimit: 35_000,
  });
  assert.equal(U.educationParametersForYear(2025)?.qualifiedTuitionProgram.elementarySecondaryExpenseAnnualLimit, 10_000);
  assert.equal(U.educationParametersForYear(2025)?.qualifiedTuitionProgram.elementarySecondaryExpenseScope, "varies_within_year");
  assert.equal(U.educationParametersForYear(2024)?.qualifiedTuitionProgram.elementarySecondaryExpenseScope, "tuition");
  assert.equal(U.educationParametersForYear(2018)?.qualifiedTuitionProgram.elementarySecondaryExpenseScope, "tuition");
  assert.equal(U.educationParametersForYear(2017)?.qualifiedTuitionProgram.elementarySecondaryExpenseAnnualLimit, null);
  assert.equal(U.educationParametersForYear(2017)?.qualifiedTuitionProgram.elementarySecondaryExpenseScope, null);
  assert.equal(U.educationParametersForYear(2018)?.qualifiedTuitionProgram.qualifiedEducationLoanLifetimeLimit, null);
  assert.equal(U.educationParametersForYear(2023)?.qualifiedTuitionProgram.rothIraRolloverLifetimeLimit, null);
  assert.ok(U.educationSourceMetadata().some((source) => source.id === "pl-119-21"));
  assert.throws(() => U.educationParametersForYear(2026.5), (error: unknown) => error instanceof ParameterError);
});

test("exposes the IRC 529A ABLE table and its 2026 separation from the IRC 2503(b) exclusion", () => {
  // Pub. L. 113-295 div. B section 102(f)(1): taxable years beginning after December 31, 2014.
  assert.deepEqual(U.supportedAbleTaxYears(), { minimum: 2015, maximum: 2027 });
  assert.equal(U.ableParametersForYear(2014), null);
  // Rev. Proc. 2014-61: "the first $14,000 of gifts" for 2015, which IRC
  // 529A(b)(2)(B)(i) adopts. Age 26 under IRC 529A(e)(1)(A) as enacted, and no
  // employed-beneficiary contribution before Pub. L. 115-97 section 11024.
  assert.deepEqual(U.ableParametersForYear(2015)?.ableAccount, {
    state: "statutory_dollar_limit",
    annualContributionLimit: 14_000,
    section2503bExclusion: 14_000,
    equalsSection2503bExclusion: true,
    ableToWorkContributionAvailable: false,
    disabilityOnsetAgeLimit: 26,
  });
  // Pub. L. 115-97 section 11024(c): taxable years beginning after December 22, 2017.
  assert.equal(U.ableParametersForYear(2017)?.ableAccount.ableToWorkContributionAvailable, false);
  assert.equal(U.ableParametersForYear(2018)?.ableAccount.ableToWorkContributionAvailable, true);
  // Rev. Proc. 2024-40: $19,000 for 2025, still the gift exclusion.
  assert.equal(U.ableParametersForYear(2025)?.ableAccount.annualContributionLimit, 19_000);
  // Rev. Proc. 2025-32: section 4.34 states $20,000 for ABLE "instead of" the
  // $19,000 of section 4.42(1). Pub. L. 117-328 div. T section 124 raises the
  // onset age to 46, and Pub. L. 119-21 section 70115(a)(2) keeps the
  // employed-beneficiary contribution.
  assert.deepEqual(U.ableParametersForYear(2026)?.ableAccount, {
    state: "statutory_dollar_limit",
    annualContributionLimit: 20_000,
    section2503bExclusion: 19_000,
    equalsSection2503bExclusion: false,
    ableToWorkContributionAvailable: true,
    disabilityOnsetAgeLimit: 46,
  });
  assert.ok(U.ableSourceMetadata().some((source) => source.id === "irs-rev-proc-2025-32"));
  assert.throws(() => U.ableParametersForYear(2026.5), (error: unknown) => error instanceof ParameterError);
});

test("exposes the IRC 23 and IRC 137 adoption table through each statutory change", () => {
  // Pub. L. 104-188 section 1807: taxable years beginning after December 31, 1996,
  // $5,000 ($6,000 for a child with special needs), reduced above $75,000 over $40,000.
  assert.deepEqual(U.supportedAdoptionTaxYears(), { minimum: 1997, maximum: 2027 });
  assert.equal(U.adoptionParametersForYear(1996), null);
  assert.deepEqual(U.adoptionParametersForYear(1997)?.adoptionCredit, {
    state: "statutory_dollar_limit",
    codeSection: "23",
    dollarLimit: 5_000,
    specialNeedsDollarLimit: 6_000,
    specialNeedsCreditAmount: null,
    phaseout: [75_000, 115_000],
    refundability: "nonrefundable",
    refundablePortionLimit: null,
  });
  // Pub. L. 107-16 section 202(b) and (g): $10,000 and $150,000 for 2002, but the
  // flat special-needs amount of section 202(a) only from 2003 (Rev. Proc. 2002-70: $10,160).
  assert.equal(U.adoptionParametersForYear(2002)?.adoptionCredit.dollarLimit, 10_000);
  assert.equal(U.adoptionParametersForYear(2002)?.adoptionCredit.specialNeedsCreditAmount, null);
  assert.equal(U.adoptionParametersForYear(2003)?.adoptionAssistanceExclusion.specialNeedsExclusionAmount, 10_160);
  // Rev. Proc. 2010-35: Pub. L. 111-148 section 10909 moved the credit to IRC 36C,
  // made it refundable and raised 2010 from $12,170 to $13,170.
  assert.equal(U.adoptionParametersForYear(2010)?.adoptionCredit.codeSection, "36C");
  assert.equal(U.adoptionParametersForYear(2010)?.adoptionCredit.dollarLimit, 13_170);
  assert.equal(U.adoptionParametersForYear(2010)?.adoptionCredit.refundability, "refundable");
  // Pub. L. 111-312 section 101(b): nonrefundable IRC 23 again after 2011 (Rev. Proc. 2011-52: $12,650).
  assert.equal(U.adoptionParametersForYear(2012)?.adoptionCredit.codeSection, "23");
  assert.equal(U.adoptionParametersForYear(2012)?.adoptionCredit.refundability, "nonrefundable");
  // Pub. L. 119-21 section 70402: up to $5,000 refundable for taxable years after 2024.
  assert.equal(U.adoptionParametersForYear(2025)?.adoptionCredit.refundablePortionLimit, 5_000);
  // Rev. Proc. 2025-32 sections 4.04 and 4.18: $17,670, phase-out from $265,080 to
  // $305,080, and a $5,120 refundable portion.
  assert.deepEqual(U.adoptionParametersForYear(2026), {
    year: 2026,
    adoptionCredit: {
      state: "statutory_dollar_limit",
      codeSection: "23",
      dollarLimit: 17_670,
      specialNeedsDollarLimit: 17_670,
      specialNeedsCreditAmount: 17_670,
      phaseout: [265_080, 305_080],
      refundability: "partially_refundable",
      refundablePortionLimit: 5_120,
    },
    adoptionAssistanceExclusion: {
      state: "statutory_dollar_limit",
      dollarLimit: 17_670,
      specialNeedsDollarLimit: 17_670,
      specialNeedsExclusionAmount: 17_670,
      phaseout: [265_080, 305_080],
    },
  });
  assert.ok(U.adoptionSourceMetadata().some((source) => source.id === "irs-rev-proc-2010-35"));
  assert.throws(() => U.adoptionParametersForYear(2026.5), (error: unknown) => error instanceof ParameterError);
});

test("exposes the QSEHRA, excepted benefit HRA and individual coverage HRA table", () => {
  // Pub. L. 114-255 section 18001: IRC 9831(d) for years beginning after December 31, 2016.
  assert.deepEqual(U.supportedHraTaxYears(), { minimum: 2017, maximum: 2027 });
  assert.equal(U.hraParametersForYear(2016), null);
  // Notice 2017-67 footnote 5: indexing raised the $10,000 family limit to $10,050
  // for 2017 and left $4,950 unchanged. T.D. 9867's rules start with 2020 plan years.
  assert.deepEqual(U.hraParametersForYear(2017), {
    year: 2017,
    qualifiedSmallEmployerHra: { state: "statutory_dollar_limit", yearBasis: "calendar_year", selfOnlyLimit: 4_950, familyLimit: 10_050 },
    exceptedBenefitHra: { state: "unavailable", yearBasis: "plan_year", annualLimit: null },
    individualCoverageHra: { state: "unavailable", yearBasis: "plan_year", annualLimit: null },
  });
  // T.D. 9867: 26 CFR 54.9831-1(c)(3)(viii)(B)(1) "$1,800", and 26 CFR 54.9802-4 with
  // no dollar limit, for plan years beginning on or after January 1, 2020.
  assert.equal(U.hraParametersForYear(2020)?.exceptedBenefitHra.annualLimit, 1_800);
  assert.deepEqual(U.hraParametersForYear(2020)?.individualCoverageHra, {
    state: "available_without_statutory_dollar_limit",
    yearBasis: "plan_year",
    annualLimit: null,
  });
  // Rev. Proc. 2020-43: the indexed amount "remains $1,800" for 2021 plan years.
  assert.equal(U.hraParametersForYear(2021)?.exceptedBenefitHra.annualLimit, 1_800);
  // Rev. Proc. 2025-32: $6,450 ($13,100 for family coverage); Rev. Proc. 2025-19 section 2.02: $2,200.
  assert.deepEqual(U.hraParametersForYear(2026)?.qualifiedSmallEmployerHra, {
    state: "statutory_dollar_limit",
    yearBasis: "calendar_year",
    selfOnlyLimit: 6_450,
    familyLimit: 13_100,
  });
  assert.equal(U.hraParametersForYear(2026)?.exceptedBenefitHra.annualLimit, 2_200);
  assert.ok(U.hraSourceMetadata().some((source) => source.id === "td-9867"));
  assert.throws(() => U.hraParametersForYear(2026.5), (error: unknown) => error instanceof ParameterError);
});

test("exposes the IRC 132(f) commuter table with every retroactive correction applied", () => {
  // Pub. L. 105-178 section 9010(b): $65 and $175 for taxable years beginning after 1998.
  assert.deepEqual(U.supportedCommuterTaxYears(), { minimum: 1999, maximum: 2027 });
  assert.equal(U.commuterParametersForYear(1998), null);
  assert.deepEqual(U.commuterParametersForYear(1999), {
    year: 1999,
    transitAndVanpool: { state: "statutory_dollar_limit", monthlyLimit: 65, monthlyLimitsByMonth: null },
    parking: { state: "statutory_dollar_limit", monthlyLimit: 175 },
    bicycleCommuting: { state: "unavailable", monthlyAmount: null },
  });
  // Pub. L. 105-178 section 9010(c): $100 transit from 2002 (Rev. Proc. 2001-59).
  assert.equal(U.commuterParametersForYear(2002)?.transitAndVanpool.monthlyLimit, 100);
  // Rev. Proc. 2008-66 printed $120; Pub. L. 111-5 section 1151 applies the $230 parking
  // amount to months beginning on or after February 17, 2009. Pub. L. 110-343 section 211
  // adds the $20 bicycle amount for taxable years after 2008.
  assert.deepEqual(U.commuterParametersForYear(2009)?.transitAndVanpool, {
    state: "statutory_dollar_limit_varies_within_year",
    monthlyLimit: null,
    monthlyLimitsByMonth: [120, 120, 230, 230, 230, 230, 230, 230, 230, 230, 230, 230],
  });
  assert.equal(U.commuterParametersForYear(2009)?.bicycleCommuting.monthlyAmount, 20);
  // Rev. Proc. 2013-15 section 3 corrects 2012 to $240 after Pub. L. 112-240 section 203.
  assert.equal(U.commuterParametersForYear(2012)?.transitAndVanpool.monthlyLimit, 240);
  // Notice 2016-6: $255 for both in 2016, not Rev. Proc. 2015-53's $130 transit.
  assert.equal(U.commuterParametersForYear(2016)?.transitAndVanpool.monthlyLimit, 255);
  // Pub. L. 115-97 section 11047 suspends bicycle commuting for 2018-2025.
  assert.equal(U.commuterParametersForYear(2017)?.bicycleCommuting.state, "statutory_dollar_limit");
  assert.equal(U.commuterParametersForYear(2018)?.bicycleCommuting.state, "unavailable");
  // Rev. Proc. 2025-32: $340 for both; Pub. L. 119-21 section 70112(a) repeals bicycle commuting.
  assert.deepEqual(U.commuterParametersForYear(2026), {
    year: 2026,
    transitAndVanpool: { state: "statutory_dollar_limit", monthlyLimit: 340, monthlyLimitsByMonth: null },
    parking: { state: "statutory_dollar_limit", monthlyLimit: 340 },
    bicycleCommuting: { state: "unavailable", monthlyAmount: null },
  });
  assert.ok(U.commuterSourceMetadata().some((source) => source.id === "pl-114-113"));
  assert.throws(() => U.commuterParametersForYear(2026.5), (error: unknown) => error instanceof ParameterError);
});

test("exposes the 2027 rows Rev. Proc. 2026-35 publishes, and no later year", () => {
  // Rev. Proc. 2026-35 section 3.16: $3,500, carryover $700. IRC 129(a)(2)(A) is not indexed.
  assert.deepEqual(U.fsaParametersForYear(2027), {
    year: 2027,
    healthFsa: { state: "statutory_dollar_limit", salaryReductionLimit: 3_500, carryoverLimit: 700 },
    dependentCare: { state: "statutory_dollar_limit", exclusionLimit: 7_500, marriedFilingSeparatelyExclusionLimit: 3_750 },
  });
  // Section 3.17: $5,400, the first IRC 127(a)(2) amount indexed under Pub. L. 119-21
  // section 70412(b). The IRC 529 and IRC 530 amounts are not indexed.
  assert.deepEqual(U.educationParametersForYear(2027), {
    ...U.educationParametersForYear(2026),
    year: 2027,
    educationalAssistanceProgram: { state: "statutory_dollar_limit", annualExclusionLimit: 5_400 },
  });
  // Section 3.36 states $20,000 for ABLE and section 3.46(1) a $20,000 gift exclusion.
  assert.deepEqual(U.ableParametersForYear(2027)?.ableAccount, {
    state: "statutory_dollar_limit",
    annualContributionLimit: 20_000,
    section2503bExclusion: 20_000,
    equalsSection2503bExclusion: true,
    ableToWorkContributionAvailable: true,
    disabilityOnsetAgeLimit: 46,
  });
  // Sections 3.04 and 3.20: $18,250, phase-out from $273,680 to $313,680, $5,280 refundable.
  assert.deepEqual(U.adoptionParametersForYear(2027), {
    year: 2027,
    adoptionCredit: {
      state: "statutory_dollar_limit",
      codeSection: "23",
      dollarLimit: 18_250,
      specialNeedsDollarLimit: 18_250,
      specialNeedsCreditAmount: 18_250,
      phaseout: [273_680, 313_680],
      refundability: "partially_refundable",
      refundablePortionLimit: 5_280,
    },
    adoptionAssistanceExclusion: {
      state: "statutory_dollar_limit",
      dollarLimit: 18_250,
      specialNeedsDollarLimit: 18_250,
      specialNeedsExclusionAmount: 18_250,
      phaseout: [273_680, 313_680],
    },
  });
  // Section 3.68: $6,700 ($13,550 for family coverage). Rev. Proc. 2026-24 section 3.02: $2,250.
  assert.deepEqual(U.hraParametersForYear(2027), {
    year: 2027,
    qualifiedSmallEmployerHra: { state: "statutory_dollar_limit", yearBasis: "calendar_year", selfOnlyLimit: 6_700, familyLimit: 13_550 },
    exceptedBenefitHra: { state: "statutory_dollar_limit", yearBasis: "plan_year", annualLimit: 2_250 },
    individualCoverageHra: { state: "available_without_statutory_dollar_limit", yearBasis: "plan_year", annualLimit: null },
  });
  // Section 3.18: $350 for both; bicycle commuting stays repealed.
  assert.deepEqual(U.commuterParametersForYear(2027), {
    year: 2027,
    transitAndVanpool: { state: "statutory_dollar_limit", monthlyLimit: 350, monthlyLimitsByMonth: null },
    parking: { state: "statutory_dollar_limit", monthlyLimit: 350 },
    bicycleCommuting: { state: "unavailable", monthlyAmount: null },
  });
  assert.equal(U.fsaParametersForYear(2028), null);
  assert.equal(U.educationParametersForYear(2028), null);
  assert.equal(U.ableParametersForYear(2028), null);
  assert.equal(U.adoptionParametersForYear(2028), null);
  assert.equal(U.hraParametersForYear(2028), null);
  assert.equal(U.commuterParametersForYear(2028), null);
});

test("rejects a bare FSA account type but accepts each unambiguous spelling", () => {
  assert.equal(U.normalizeAccountType("health fsa"), AccountType.HEALTH_FSA);
  assert.equal(U.normalizeAccountType("Medical-FSA"), AccountType.HEALTH_FSA);
  assert.throws(
    () => U.normalizeAccountType("FSA"),
    (error: unknown) =>
      error instanceof ParameterError &&
      error.code === "INVALID_ACCOUNT_TYPE" &&
      error.message.includes("health_fsa") &&
      error.message.includes("dependent_care_fsa"),
  );
});

test("validates health FSA plan facts before calculating anything", () => {
  const build = (healthFsa: Record<string, unknown>) => () =>
    U.calculate({
      taxYear: 2026,
      filingStatus: "S",
      persons: [{ id: "t", birthYear: 1980 }],
      accounts: [{ id: "f", ownerId: "t", type: "health_fsa", planRules: { healthFsa } }],
    });
  const codeIs = (code: string) => (error: unknown) =>
    error instanceof ParameterError && error.code === code;

  assert.throws(build({ purpose: "general" }), codeIs("INVALID_HEALTH_FSA_PURPOSE"));
  assert.throws(build({ offersCarryover: "yes" }), codeIs("INVALID_BOOLEAN"));
  assert.throws(build({ planYearIsCalendarYear: 1 }), codeIs("INVALID_BOOLEAN"));
  assert.throws(build({ priorYearUnusedAmount: -1 }), codeIs("INVALID_MONEY"));
  assert.throws(build({ employerFlexCredit: "500" }), codeIs("INVALID_MONEY"));
  assert.throws(
    () =>
      U.calculate({
        taxYear: 2026,
        filingStatus: "S",
        persons: [{ id: "t", birthYear: 1980 }],
        accounts: [
          { id: "f", ownerId: "t", type: "health_fsa", planRules: { healthFsa: 3_400 as never } },
        ],
      }),
    codeIs("INVALID_INPUT_OBJECT"),
  );
});

test("the health FSA builder reaches every IRC 125(i) plan fact", () => {
  const result = U.forTaxYear(2026)
    .taxpayer("t", (person) => person.bornIn(1985).w2Compensation(150_000))
    .account("f", "t", AccountType.HEALTH_FSA, (plan) =>
      plan
        .employer("e")
        .healthFsaPurpose("post_deductible")
        .healthFsaCarryover(true, 700)
        .healthFsaEmployerFlexCredit(250, false)
        .healthFsaCalendarPlanYear(),
    )
    .calculate();
  const fsa = account(result, "f");
  assert.equal(fsa.status, CalculationStatus.DETERMINATE);
  assert.equal(fsa.statutoryMaximumAnnualContribution, 3_400);
  assert.equal(fsa.healthFsa?.purpose, "post_deductible");
  assert.equal(fsa.healthFsa?.disqualifiesHsaEligibility, false);
  assert.equal(fsa.healthFsa?.carryoverFromPriorYear, 660);
  assert.equal(fsa.healthFsa?.forfeitedAmount, 40);
  assert.equal(fsa.healthFsa?.employerFlexCreditCountedAgainstLimit, 0);
});

test("validates IRC 129 earned income facts before calculating anything", () => {
  // The IRC 129(b)(1) facts describe the people on the return, not the program,
  // so they are validated on the person rather than on plan rules.
  const buildPerson = (person: Record<string, unknown>) => () =>
    U.calculate({
      taxYear: 2026,
      filingStatus: "S",
      persons: [{ id: "t", birthYear: 1985, ...person }],
      accounts: [{ id: "d", ownerId: "t", type: "dependent_care_fsa" }],
    });
  const build = (dependentCareFsa: Record<string, unknown>) => () =>
    U.calculate({
      taxYear: 2026,
      filingStatus: "S",
      persons: [{ id: "t", birthYear: 1985 }],
      accounts: [
        { id: "d", ownerId: "t", type: "dependent_care_fsa", planRules: { dependentCareFsa } },
      ],
    });
  const codeIs = (code: string) => (error: unknown) =>
    error instanceof ParameterError && error.code === code;

  assert.throws(buildPerson({ dependentCareEarnedIncome: -1 }), codeIs("INVALID_MONEY"));
  assert.throws(buildPerson({ dependentCareEarnedIncome: "60000" }), codeIs("INVALID_MONEY"));
  assert.throws(buildPerson({ isStudentOrIncapableOfSelfCare: "yes" }), codeIs("INVALID_BOOLEAN"));
  assert.throws(build({ planDocumentLimit: -1 }), codeIs("INVALID_MONEY"));
  assert.equal(U.normalizeAccountType("DCAP"), AccountType.DEPENDENT_CARE_FSA);
  assert.equal(U.normalizeAccountType("dependent care assistance"), AccountType.DEPENDENT_CARE_FSA);
});

test("the dependent care builder reaches the IRC 129(b) earned income facts", () => {
  const result = U.forTaxYear(2026)
    .filingStatus(FilingStatus.MARRIED_FILING_JOINTLY)
    .taxpayer("t", (person) => person.bornIn(1985).dependentCareEarnedIncome(90_000))
    .spouse("s", (person) => person.bornIn(1986).dependentCareEarnedIncome(4_000))
    .account("d", "t", AccountType.DEPENDENT_CARE_FSA, (plan) => plan.employer("e"))
    .calculate();
  const dc = account(result, "d");
  assert.equal(dc.status, CalculationStatus.DETERMINATE);
  // The statutory maximum is the IRC 129(a)(2)(A) amount; what the supplied
  // earned income allows within it is the input-based maximum.
  assert.equal(dc.statutoryMaximumAnnualContribution, 7_500);
  assert.equal(dc.maximumAnnualContributionBasedOnInputs, 4_000);
  assert.equal(dc.dependentCareFsa?.statutoryExclusion, 7_500);
  assert.equal(dc.dependentCareFsa?.earnedIncomeLimitation, 4_000);
  assert.equal(dc.federalTaxEffects.federalAgiReduction, 0);
  assert.equal(dc.federalTaxEffects.ficaWageReduction, 4_000);
});

test("the IRC 223(b)(5)(B)(ii) division diagnostic does not claim a shared limit it is not reporting", () => {
  // Both spouses hold family coverage all year in 2005, when IRC 223(b)(2) still
  // capped each month by the plan's annual deductible, and the spouse's family
  // plan states 400 -- below the 2005 family minimum of 2000 (Rev. Proc.
  // 2004-71). That impeaches the division under Notice 2004-50 Q&A-31 *and*,
  // because a family plan is a candidate for the IRC 223(b)(5)(A) lowest
  // deductible, leaves the amount being divided undeterminable too. Both
  // diagnostics fire, and the division one must not end by saying the shared
  // limit still reports the limitation when the pool beside it is null.
  const result = U.calculate({
    taxYear: 2005,
    filingStatus: FilingStatus.MARRIED_FILING_JOINTLY,
    persons: [{ id: "t", birthYear: 1970 }, { id: "s", birthYear: 1972 }],
    accounts: [
      { id: "a", ownerId: "t", type: AccountType.HSA, planRules: { hsa: { coverageTier: "family", hdhpAnnualDeductible: 5_000 } } },
      { id: "b", ownerId: "s", type: AccountType.HSA, planRules: { hsa: { coverageTier: "family", hdhpAnnualDeductible: 400 } } },
    ],
  });
  const codes = result.diagnostics.map((entry) => entry.code);
  assert.ok(codes.includes("HSA_SHARED_FAMILY_LIMIT_INDETERMINATE"));
  const division = result.diagnostics.find((entry) => entry.code === "HSA_FAMILY_LIMIT_DIVISION_INDETERMINATE");
  assert.ok(division, "expected the division diagnostic");
  const pool = account(result, "a").sharedLimits.find((entry) => entry.id === "hsa223b5:t|s");
  assert.equal(pool?.limit, null);
  assert.ok(
    !division.message.includes("shared limit still reports it"),
    `division diagnostic claims a limit that is null: ${division.message}`,
  );
  assert.ok(division.message.includes("HSA_SHARED_FAMILY_LIMIT_INDETERMINATE"));
});

// Fixed priorities preserve allocation order while permuting the fact statements.
// Expected statuses/diagnostics live in the shared, authority-derived vectors;
// this assertion additionally pins every public field of each account.
const ownerNormalizationVectors = JSON.parse(readFileSync(
  new URL("../../data/conformance-vectors.json", import.meta.url), "utf8",
)).vectors as Array<{ name: string; input: Parameters<typeof U.calculate>[0] }>;
for (const vector of ownerNormalizationVectors.filter((entry) =>
  entry.name.startsWith("HSA owner normalization:") && !entry.name.endsWith(" reversed"))) {
  test(`${vector.name} is invariant under account permutation`, () => {
    const forward = U.calculate(vector.input);
    const reverse = U.calculate({ ...vector.input, accounts: [...vector.input.accounts].reverse() });
    for (const input of vector.input.accounts) {
      assert.deepEqual(account(forward, input.id), account(reverse, input.id));
    }
  });
}

const normalizationFollowups = JSON.parse(readFileSync(
  new URL("../../data/conformance-vectors.json", import.meta.url), "utf8",
)).vectors as Array<{ name: string; input: Parameters<typeof U.calculate>[0] }>;
test("nonempty unusable person HSA statements never assert no coverage", () => {
  const vector = normalizationFollowups.find((entry) => entry.name ===
    "2026 nonempty unusable person HSA coverage is not explicit no coverage")!;
  for (const hsaCoverage of [{ hdhpAnnualDeductible: 3_400 }, { eligibleMonths: [1] }]) {
    const input = structuredClone(vector.input);
    input.persons[1].hsaCoverage = hsaCoverage;
    const row = account(U.calculate(input), "t-hsa");
    const codes = new Set(row.diagnostics.map(({ code }) => code));
    if ("eligibleMonths" in hsaCoverage) {
      // January eligibility is stated; either missing tier becomes family
      // beside the owner. Q&A-31 leaves eleven months whole and divides one:
      // 8750 - (8750 / 12 / 2) = 8385.42, never the sole-spouse 8750.
      assert.equal(row.statutoryMaximumAnnualContribution, 8385.42);
      assert.ok(codes.has("HSA_COHERENT_COVERAGE_COMPLETIONS_AGREE"));
      continue;
    }
    assert.equal(row.statutoryMaximumAnnualContribution, null);
    assert.equal(row.status, CalculationStatus.INDETERMINATE);
    assert.ok(codes.has("HSA_SPOUSE_COVERAGE_FACTS_REQUIRED"));
    assert.ok(codes.has("HSA_FAMILY_LIMIT_DIVISION_INDETERMINATE"));
    assert.ok(!codes.has("HSA_SOLE_ELIGIBLE_SPOUSE_TAKES_WHOLE_FAMILY_LIMIT"));
  }
});
test("the married capped-year comparison preserves deductible conflict provenance", () => {
  const vector = normalizationFollowups.find((entry) => entry.name ===
    "2005 supplied conflicting HSA deductibles A first")!;
  for (const reverse of [false, true]) {
    const input = structuredClone(vector.input);
    input.filingStatus = FilingStatus.MARRIED_FILING_JOINTLY;
    input.persons.push({ id: "s", role: "spouse", birthYear: 1980 });
    for (const a of input.accounts) a.planRules!.hsa!.coverageTier = "family";
    input.accounts.push({ id: "s-hsa", ownerId: "s", type: AccountType.HSA,
      priority: 3, planRules: { hsa: { coverageTier: "family", hdhpAnnualDeductible: 4_000 } } });
    if (reverse) input.accounts.reverse();
    const result = U.calculate(input);
    for (const a of input.accounts) {
      const row = account(result, a.id);
      assert.equal(row.status, CalculationStatus.INDETERMINATE);
      assert.equal(row.statutoryMaximumAnnualContribution, null);
      assert.ok(!row.diagnostics.some(({ code }) => code === "HSA_HDHP_ANNUAL_DEDUCTIBLE_REQUIRED"));
    }
  }
});

test("missing married person records leave the Archer operand unestablished even with a whole share", () => {
  for (const taxYear of [2005, 2026]) {
    for (const filingStatus of [FilingStatus.MARRIED_FILING_JOINTLY, FilingStatus.MARRIED_FILING_SEPARATELY]) {
      for (const role of ["taxpayer", "spouse"] as const) {
        for (const taxpayerShare of [0.25, role === "taxpayer" ? 1 : 0]) {
          const result = U.calculate({ taxYear, filingStatus,
            persons: [{ id: "owner", role, birthYear: 1980 }],
            accounts: [{ id: "a", ownerId: "owner", type: AccountType.HSA,
              planRules: { hsa: { coverageTier: "family", hdhpAnnualDeductible: 3_400 } } }],
            hsaFamilyLimitDivision: { status: "agreed", taxpayerShare } });
          const row = account(result, "a");
          // A known share does not establish the absent partner's Archer amount.
          assert.equal(row.statutoryMaximumAnnualContribution, null);
          assert.equal(row.status, CalculationStatus.INDETERMINATE);
          assert.equal(row.diagnostics.some(({ code }) => code === "HSA_SPOUSE_COVERAGE_FACTS_REQUIRED"), true);
        }
      }
    }
  }
});

test("an agreed whole share with both person records retains paragraph-5 Archer ordering for either owner role", () => {
  const vector = normalizationFollowups.find((entry) => entry.name ===
    "2026 known partner agreed whole preserves the age-55 amount after Archer reduction")!;
  for (const role of ["taxpayer", "spouse"] as const) {
    for (const filingStatus of [FilingStatus.MARRIED_FILING_JOINTLY, FilingStatus.MARRIED_FILING_SEPARATELY]) {
      const input = structuredClone(vector.input);
      input.filingStatus = filingStatus;
      input.persons[0].role = role;
      input.persons[1].role = role === "taxpayer" ? "spouse" : "taxpayer";
      input.hsaFamilyLimitDivision = { status: "agreed", taxpayerShare: role === "taxpayer" ? 1 : 0 };
      const row = account(U.calculate(input), "a");
      assert.equal(row.statutoryMaximumAnnualContribution, 1_000);
      assert.equal(row.hsa?.archerMsaLimitReduction, 8_750);
      assert.equal(row.hsa?.archerMsaReductionPrecedesFamilyDivision, true);
      assert.equal(row.hsa?.familyLimitShare, 1);
    }
  }
});

test("payroll parameter and scenario builder snapshots are detached", () => {
  assert.deepEqual(U.supportedPayrollTaxYears(), { minimum: 1991, maximum: 2027 });
  const row = U.payrollParametersForYear(2026)!;
  row.contributionAndBenefitBase = 1;
  assert.equal(U.payrollParametersForYear(2026)!.contributionAndBenefitBase, 184500);
  assert.equal(U.payrollParametersForYear(1990), null);
  const persons = [{ id: "t", wages: [{ employerId: "e", socialSecurityWages: 10000, medicareWages: 10000 }] }];
  const builder = U.forTaxYear(2026).payrollTax(persons);
  persons[0]!.wages[0]!.medicareWages = 0;
  const wages = builder.toInput().payrollTax!.persons[0]!.wages;
  assert.ok(Array.isArray(wages));
  assert.equal(wages[0]!.medicareWages, 10000);
});

const PROVENANCE_TABLES = [
  ["parametersForYear", "parameterSourcesForYear", "supportedTaxYears", "sourceMetadata"],
  ["hsaParametersForYear", "hsaParameterSourcesForYear", "supportedHsaTaxYears", "hsaSourceMetadata"],
  ["fsaParametersForYear", "fsaParameterSourcesForYear", "supportedFsaTaxYears", "fsaSourceMetadata"],
  ["payrollParametersForYear", "payrollParameterSourcesForYear", "supportedPayrollTaxYears", "payrollSourceMetadata"],
  ["educationParametersForYear", "educationParameterSourcesForYear", "supportedEducationTaxYears", "educationSourceMetadata"],
  ["ableParametersForYear", "ableParameterSourcesForYear", "supportedAbleTaxYears", "ableSourceMetadata"],
  ["adoptionParametersForYear", "adoptionParameterSourcesForYear", "supportedAdoptionTaxYears", "adoptionSourceMetadata"],
  ["hraParametersForYear", "hraParameterSourcesForYear", "supportedHraTaxYears", "hraSourceMetadata"],
  ["commuterParametersForYear", "commuterParameterSourcesForYear", "supportedCommuterTaxYears", "commuterSourceMetadata"],
] as const;

test("every attributed figure exists in its row and cites listed sources", () => {
  const api = U as unknown as Record<string, (...args: unknown[]) => unknown>;
  for (const [rowLookup, sourceLookup, rangeLookup, metadataLookup] of PROVENANCE_TABLES) {
    const range = api[rangeLookup]!() as { minimum: number; maximum: number };
    const listed = new Set((api[metadataLookup]!() as Array<{ id: string }>).map((source) => source.id));
    let attributed = 0;
    for (let year = range.minimum; year <= range.maximum; year += 1) {
      const row = api[rowLookup]!(year) as Record<string, unknown> | null;
      const sources = api[sourceLookup]!(year) as { taxYear: number; figures: Record<string, unknown> } | null;
      assert.equal(sources === null, row === null, `${sourceLookup}(${year}) and ${rowLookup}(${year}) disagree on null`);
      if (row === null || sources === null) continue;
      assert.equal(sources.taxYear, year);
      const visit = (node: Record<string, unknown>, value: unknown, path: string[]): void => {
        if (Array.isArray(node.sources)) {
          attributed += 1;
          assert.notEqual(value, undefined, `${sourceLookup}(${year}) attributes ${path.join(".")}, which the row does not have`);
          assert.equal(typeof node.citation, "string");
          assert.ok(node.note === null || typeof node.note === "string");
          for (const source of node.sources as Array<Record<string, string>>) {
            for (const key of ["id", "title", "url", "authority"]) assert.equal(typeof source[key], "string", `${path.join(".")} source ${key}`);
            assert.ok(source.url!.startsWith("https://"));
            assert.ok(listed.has(source.id!), `${source.id} is not in ${metadataLookup}()`);
          }
          return;
        }
        for (const [key, child] of Object.entries(node)) {
          visit(child as Record<string, unknown>, (value as Record<string, unknown> | undefined)?.[key], [...path, key]);
        }
      };
      visit(sources.figures, row, []);
    }
    assert.ok(attributed > 0, `${sourceLookup} attributes no figure in any year`);
  }
});

test("provenance lookups refuse the years their tables refuse", () => {
  assert.throws(() => U.parameterSourcesForYear(2028), (error: unknown) => error instanceof UnsupportedTaxYearError);
  assert.throws(() => U.parameterSourcesForYear(2026.5), (error: unknown) => error instanceof ParameterError && error.code === "INVALID_TAX_YEAR");
  assert.equal(U.payrollParameterSourcesForYear(1990), null);
  assert.throws(() => U.hsaParameterSourcesForYear(Number.NaN), (error: unknown) => error instanceof ParameterError && error.code === "INVALID_TAX_YEAR");
});

test("provenance snapshots are detached from the embedded table", () => {
  const first = U.parameterSourcesForYear(2026);
  const leaf = first.figures.electiveDeferral402g as { sources: Array<Record<string, string>> };
  leaf.sources[0]!.title = "changed";
  leaf.sources.length = 0;
  const again = U.parameterSourcesForYear(2026).figures.electiveDeferral402g as { sources: Array<Record<string, string>> };
  assert.ok(again.sources.length > 0);
  assert.notEqual(again.sources[0]!.title, "changed");
  assert.notEqual(U.sourceMetadata().find((source) => source.id === again.sources[0]!.id)?.title, "changed");
});
