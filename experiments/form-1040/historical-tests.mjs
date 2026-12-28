// Independent print-order transcriptions from the prior-year forms. The two AGI
// occurrences have different line IDs even though the second copies the first.
const early = `7 wages, 8a taxable_interest, 8b exempt_interest, 9a ordinary_dividends, 9b qualified_dividends,
  10 taxable_state_refunds, 11 alimony_received, 12 business_income, 13 capital_gain_loss, 14 other_gains,
  15a ira_distributions, 15b taxable_ira, 16a pensions, 16b taxable_pensions, 17 rental_and_passthrough,
  18 farm_income, 19 unemployment, 20a social_security, 20b taxable_social_security, 21 other_income,
  22 total_income, 23 educator_expenses, 24 employee_expenses, 25 hsa_deduction, 26 moving_expenses,
  27 se_tax_deduction, 28 self_employed_retirement, 29 self_employed_health, 30 withdrawal_penalty,
  31a alimony_paid, 32 ira_deduction, 33 student_loan_interest, 34 tuition_and_fees,
  35 domestic_production_deduction, 36 adjustments, 37 adjusted_gross_income, 38 adjusted_gross_income,
  40 deduction, 41 income_before_exemptions, 42 exemptions, 43 taxable_income, 44 tax, 45 alternative_minimum_tax`
const credits = `46 tax_before_credits, 47 foreign_tax_credit, 48 dependent_care_credit, 49 education_credits,
  50 savers_credit, 51 child_tax_credit, 52 residential_energy_credits, 53 remaining_nonrefundable_credits,
  54 nonrefundable_credits, 55 tax_after_credits, 56 self_employment_tax, 57 unreported_payroll_tax,
  58 tax_favored_account_tax`
const taxes = `59a household_employment_tax, 59b homebuyer_repayment, 60 remaining_taxes, 61 total_tax,
  62 total_withheld, 63 estimated_payments`
const earned = '64a earned_income_credit, 64b combat_pay, 65 additional_child_credit, 66 opportunity_credit'
const payments = `68 extension_payment, 69 excess_social_security_rrta, 70 fuel_tax_credit, 71 other_refundable_amounts,
  72 total_payments, 73 overpayment, 74a refund, 75 applied_to_next_year, 76 amount_owed, 77 estimated_penalty`
const reserved = `${early}, ${credits}, ${taxes}, ${earned}, ${payments}`
const premium = `${early}, 46 advance_premium_repayment, 47 tax_before_credits, 48 foreign_tax_credit,
  49 dependent_care_credit, 50 education_credits, 51 savers_credit, 52 child_tax_credit,
  53 residential_energy_credits, 54 remaining_nonrefundable_credits, 55 nonrefundable_credits,
  56 tax_after_credits, 57 self_employment_tax, 58 unreported_payroll_tax, 59 tax_favored_account_tax,
  60a household_employment_tax, 60b homebuyer_repayment, 61 individual_responsibility, 62 remaining_taxes,
  63 total_tax, 64 total_withheld, 65 estimated_payments, 66a earned_income_credit, 66b combat_pay,
  67 additional_child_credit, 68 opportunity_credit, 69 net_premium_credit, 70 extension_payment,
  71 excess_social_security_rrta, 72 fuel_tax_credit, 73 other_refundable_amounts, 74 total_payments,
  75 overpayment, 76a refund, 77 applied_to_next_year, 78 amount_owed, 79 estimated_penalty`
const short = '1 wages, 2a exempt_interest, 2b taxable_interest, 3a qualified_dividends, 3b ordinary_dividends'
export function inventory({income, tax, settlement, classic}) {
  const wages = `1 wages, ${income}, 7 capital_gain_loss, 8 additional_income, 9 total_income`
  const deductions = `13 qualified_business_income_deduction, 14 total_deductions, 15 taxable_income`
  return {
    2010: `${early}, ${credits}, 59 combined_taxes, 60 total_tax, 61 total_withheld, 62 estimated_payments,
      63 making_work_pay, ${earned}, 67 homebuyer_credit, ${payments}`,
    2011: `${early}, ${credits}, ${taxes}, ${earned}, 67 homebuyer_credit, ${payments}`,
    2012: reserved, 2013: reserved,
    2014: premium, 2015: premium, 2016: premium, 2017: premium,
    2018: `${short}, 4a retirement_distributions, 4b taxable_retirement_distributions,
      5a social_security, 5b taxable_social_security, 6 total_income, 7 adjusted_gross_income,
      8 deduction, 9 qualified_business_income_deduction, 10 taxable_income, 11 tax_before_credits,
      12 nonrefundable_credits, 13 tax_after_credits, 14 other_taxes, 15 total_tax, 16 total_withheld,
      17 refundable_credits_and_payments, 18 total_payments, 19 overpayment, 20a refund,
      21 applied_to_next_year, 22 amount_owed, 23 estimated_penalty`,
    2019: `${short}, 4a ira_distributions, 4b taxable_ira, 4c pensions, 4d taxable_pensions,
      5a social_security, 5b taxable_social_security, 6 capital_gain_loss, 7a additional_income,
      7b total_income, 8a adjustments, 8b adjusted_gross_income, 9 deduction,
      10 qualified_business_income_deduction, 11a total_deductions, 11b taxable_income, 12a tax,
      12b tax_before_credits, 13a child_and_other_dependent_credit, 13b nonrefundable_credits,
      14 tax_after_credits, 15 other_taxes, 16 total_tax, 17 total_withheld, 18a earned_income_credit,
      18b additional_child_credit, 18c opportunity_credit, 18d other_payments, 18e refundable_credits_and_payments,
      19 total_payments, 20 overpayment, 21a refund, 22 applied_to_next_year, 23 amount_owed, 24 estimated_penalty`,
    2020: `${wages}, 10a adjustments, 10b nonitemizer_charitable_deduction, 10c total_adjustments,
      11 adjusted_gross_income, 12 deduction, ${deductions}, ${tax}, 27 earned_income_credit,
      28 additional_child_credit, 29 opportunity_credit, 30 recovery_rebate_credit, ${settlement}`,
    2021: `${wages}, 10 adjustments, 11 adjusted_gross_income, 12a deduction, 12b nonitemizer_charitable_deduction,
      12c deductions_before_qbi, ${deductions}, ${tax}, 27a earned_income_credit, 27b combat_pay,
      27c prior_earned_income, 28 refundable_child_credit, 29 opportunity_credit, 30 recovery_rebate_credit, ${settlement}`,
    2022: classic,
  }
}

const beforePremium = '22 37 38 41 43 46 54 55 61 72 73 74a 76'
const afterPremium = '22 37 38 41 43 47 55 56 63 74 75 76a 78'
const recent = '9 11 14 15 18 21 22 24 25d 32 33 34 35a 37'
export const totals = {
  2010: '22 37 38 41 43 46 54 55 72 73 74a 76',
  2011: beforePremium, 2012: beforePremium, 2013: beforePremium,
  2014: afterPremium, 2015: afterPremium, 2016: afterPremium, 2017: afterPremium,
  2018: '13 15 18 19 20a 22',
  2019: '7b 8b 11a 11b 14 16 18e 19 20 21a 23',
  2020: recent + ' 10c', 2021: recent + ' 12c', 2022: recent + ' 1z',
}

// Informational amounts must never inflate income or payments. Line 36 can
// include a write-in, so the sum of the visible components need not equal it.
const earlyIncome = 'Income 100+5−6+2 = 101. Less 7 gives 94 on 37 and 38. Less 40 and 4 gives 54 then 50.'
const earlyTax = earlyIncome + ' Tax 12+2 less credit 1 is 13.'
const base = {
  inputs: { wages: 10000, taxable_interest: 500, exempt_interest: 300, business_income: -600,
    ira_distributions: 800, taxable_ira: 200, educator_expenses: 200, adjustments: 700, deduction: 4000,
    exemptions: 400, tax: 1200, alternative_minimum_tax: 200, child_tax_credit: 100, combat_pay: 500 },
  expect: { 7: 100, '8a': 5, '8b': 3, 12: -6, '15a': 8, '15b': 2, 22: 101, 23: 2, 36: 7, 37: 94,
    38: 94, 40: 40, 41: 54, 42: 4, 43: 50, 44: 12, 45: 2 },
}
const pre = { ...base.expect, 46: 14, 51: 1, 54: 1, 55: 13, '64b': 5 }
export const cases = [
  {
    year: 2010, description: earlyTax + ' Line 60 includes a write-in of 1, so tax is 16. Payments 20+1+2 = 23. Refund 7−1−3 = 3.',
    inputs: { ...base.inputs, combined_taxes: 200, total_tax: 1600, making_work_pay: 100, homebuyer_credit: 200,
      total_withheld: 2000, estimated_penalty: 100, applied_to_next_year: 300 },
    expect: { ...pre, 59: 2, 60: 16, 61: 20, 63: 1, 67: 2, 72: 23, 73: 7, '74a': 3, 75: 3, 77: 1 },
  },
  {
    year: 2011, description: earlyTax + ' Tax 13+3 = 16. After credit 2 and penalty 1, 15 is due.',
    inputs: { ...base.inputs, homebuyer_repayment: 300, homebuyer_credit: 200, estimated_penalty: 100 },
    expect: { ...pre, '59b': 3, 61: 16, 67: 2, 72: 2, 76: 15, 77: 1 },
  },
  ...[2012, 2013].map(year => ({
    year, description: earlyTax + ' Tax 13+3 = 16. Less extension payment 2 leaves 14 due. No line 67 credit.',
    inputs: { ...base.inputs, household_employment_tax: 300, extension_payment: 200 },
    expect: { ...pre, '59a': 3, 61: 16, 68: 2, 72: 2, 76: 14 },
  })),
  ...[2014, 2015, 2016, 2017].map(year => ({
    year, description: earlyIncome + ' Tax 12+2+3 = 17. Less 1 plus 4 gives 20. Withholding 30 leaves 10 refunded.',
    inputs: { ...base.inputs, advance_premium_repayment: 300, individual_responsibility: 400, total_withheld: 3000 },
    expect: { ...base.expect, 46: 3, 47: 17, 52: 1, 55: 1, 56: 16, 61: 4, 63: 20,
      64: 30, '66b': 5, 74: 30, 75: 10, '76a': 10 },
  })),
  {
    year: 2017, description: 'Blank business income adds nothing to 3. Missing adjustments block both AGI lines and taxable income.',
    inputs: { wages: 300, business_income: 'blank' }, omit: ['adjustments'],
    expect: { 7: 3, 12: 'blank', 22: 3, 36: 'unknown', 37: 'unknown', 38: 'unknown', 41: 'unknown', 43: 'unknown' },
  },
  {
    year: 2018, description: 'No inferred AGI. Tax 6−2+1 = 5 and withholding 2 leave 3 due.',
    inputs: { wages: 5000, retirement_distributions: 1000, taxable_retirement_distributions: 300,
      total_income: 6700, tax_before_credits: 600, nonrefundable_credits: 200, other_taxes: 100, total_withheld: 200 },
    omit: ['adjusted_gross_income', 'taxable_income'],
    expect: { 1: 50, '4a': 10, '4b': 3, 6: 67, 7: 'unknown', 10: 'unknown', 11: 6, 12: 2, 13: 4,
      14: 1, 15: 5, 16: 2, 18: 2, 22: 3 },
  },
  {
    year: 2019, description: 'Income 50+5−6 = 49. AGI 49−1 = 48 less deductions 40+2 leaves 6 taxable. Refund 3+2 = 5.',
    inputs: { wages: 5000, pensions: 1800, taxable_pensions: 500, capital_gain_loss: -600, adjustments: 100,
      deduction: 4000, qualified_business_income_deduction: 200, other_payments: 200, opportunity_credit: 300 },
    expect: { 1: 50, '4c': 18, '4d': 5, 6: -6, '7b': 49, '8a': 1, '8b': 48, 9: 40, 10: 2,
      '11a': 42, '11b': 6, '18c': 3, '18d': 2, '18e': 5, 19: 5, 20: 5, '21a': 5 },
  },
  {
    year: 2020, description: 'Adjustments 10+3 = 13 reduce income 100 to 87. Rebate 2 is refunded in full.',
    inputs: { wages: 10000, adjustments: 1000, nonitemizer_charitable_deduction: 300, recovery_rebate_credit: 200 },
    expect: { 1: 100, 9: 100, '10a': 10, '10b': 3, '10c': 13, 11: 87, 15: 87, 30: 2, 32: 2, 33: 2, 34: 2, '35a': 2 },
  },
  {
    year: 2021, description: 'AGI 100−10 = 90 less 40+3 then 5 leaves 42 taxable. Only credit 4 is refunded, excluding 27b and 27c.',
    inputs: { wages: 10000, adjustments: 1000, deduction: 4000, nonitemizer_charitable_deduction: 300,
      qualified_business_income_deduction: 500, combat_pay: 200, prior_earned_income: 600, refundable_child_credit: 400 },
    expect: { 1: 100, 9: 100, 10: 10, 11: 90, '12a': 40, '12b': 3, '12c': 43, 13: 5, 14: 48, 15: 42,
      '27b': 2, '27c': 6, 28: 4, 32: 4, 33: 4, 34: 4, '35a': 4 },
  },
  {
    year: 2022, description: 'Wages 90+3 exclude combat pay. Less loss 5 leaves 88 for income, AGI and taxable income.',
    inputs: { wages_w2: 9000, tips: 300, combat_pay: 200, capital_gain_loss: -500 },
    expect: { '1a': 90, '1c': 3, '1i': 2, '1z': 93, 7: -5, 9: 88, 11: 88, 15: 88 },
  },
  { year: 2012, description: 'Line 67 is reserved, so a homebuyer credit is not a valid input.', inputs: { homebuyer_credit: 100 }, expectError: 'unexpected_input' },
  { year: 2022, description: 'Line 30 is reserved, so a recovery rebate is not a valid input.', inputs: { recovery_rebate_credit: 100 }, expectError: 'unexpected_input' },
  { year: 2014, description: 'A net premium credit cannot be negative even before rounding.', inputs: { net_premium_credit: -1 }, expectError: 'invalid_input' },
]
