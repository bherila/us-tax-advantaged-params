// Independent transcriptions of the numbered amount boxes on both pages of Schedule 2.
const additions = `1a advance_premium_repayment, 1b new_vehicle_repayment, 1c used_vehicle_repayment,
  1d epe_recapture_part_one, 1e excessive_payment, 1f excessive_payment_surcharge, 1y other_tax_additions,
  1z total_tax_additions, 2 alternative_minimum_tax, 3 additional_tax`
const employment = `4 self_employment_tax, 5 tips_payroll_tax, 6 wages_payroll_tax, 7 extra_payroll_tax,
  8 tax_favored_account_tax, 9 household_employment_tax`
const other = `11 additional_medicare_tax, 12 net_investment_tax, 13 uncollected_payroll_tax,
  14 timeshare_interest, 15 deferred_installment_interest, 16 housing_credit_recapture,
  17a other_credit_recapture, 17b mortgage_subsidy_recapture, 17c hsa_distribution_tax,
  17d hsa_eligibility_tax, 17e archer_msa_tax, 17f medicare_msa_tax, 17g charity_recapture,
  17h section_409a_tax, 17i section_457a_tax, 17j excess_benefits_tax, 17k parachute_tax,
  17l trust_distribution_tax, 17m insider_stock_tax, 17n lookback_interest, 17o nonresident_tax,
  17p fund_distribution_interest, 17q fund_line_24_interest, 17z remaining_taxes, 18 total_line_17_taxes`
const end = '20 section_965_installment, 21 other_taxes'

export const inventory = {
  2023: `1 alternative_minimum_tax, 2 advance_premium_repayment, 3 additional_tax,
    ${employment}, 10 homebuyer_repayment, ${other}, ${end}`,
  2024: `${additions}, ${employment}, 10 homebuyer_repayment, ${other}, 19 epe_recapture_part_two, ${end}`,
  2025: `${additions}, ${employment}, ${other}, 19 epe_recapture_part_two, ${end}`,
  // Part II is regrouped in 2026. Section A holds income taxes, Section B employment and other taxes.
  2026: `${additions}, 4 self_employment_tax, 5 tax_favored_distribution_tax, 6 net_investment_tax,
    7 timeshare_interest, 8 deferred_installment_interest, 9 housing_credit_recapture, 10 epe_recapture_part_two,
    11 self_employment_medicare_tax, 12 section_965_installment, 13a other_credit_recapture,
    13b mortgage_subsidy_recapture, 13c hsa_distribution_tax, 13d hsa_eligibility_tax, 13e archer_msa_tax,
    13f medicare_msa_tax, 13g charity_recapture, 13h section_409a_tax, 13i section_457a_tax,
    13j excess_benefits_tax, 13k parachute_tax, 13l trust_distribution_tax, 13m insider_stock_tax,
    13n lookback_interest, 13o nonresident_tax, 13z remaining_taxes, 14 total_line_13_taxes,
    15 additional_income_taxes, 16a tips_payroll_tax, 16b wages_payroll_tax, 16c extra_payroll_tax,
    17a household_employment_tax, 17b wage_medicare_tax, 17c uncollected_payroll_tax, 17d other_employment_taxes,
    18 excess_contribution_tax, 19a fund_distribution_interest, 19b fund_line_24_interest, 19c fund_interest,
    20 employment_and_remaining_taxes, 21 other_taxes`,
}
export const totals = year => year === 2026
  ? ['1z', '3', '14', '15', '16c', '17d', '19c', '20', '21'] : ['1z', '3', '7', '18', '21']

export const cases = [
  {
    year: 2023,
    description: 'Schedule 2 line 3 adds AMT of 2 and premium repayment of 3. Line 7 adds 1+2. Line 21 counts line 7 once and adds 1 on line 4, 1 on line 10 and 2 from line 18. Form 1040 takes 5 before credits and 7 after, leaving 12 due.',
    inputs: { alternative_minimum_tax: 200, advance_premium_repayment: 300, self_employment_tax: 100,
      tips_payroll_tax: 100, wages_payroll_tax: 200, homebuyer_repayment: 100, hsa_distribution_tax: 200 },
    schedule: { 1: 2, 2: 3, 3: 5, 4: 1, 5: 1, 6: 2, 7: 3, 10: 1, '17c': 2, 18: 2, 21: 7 },
    expect: { 17: 5, 18: 5, 22: 5, 23: 7, 24: 12, 37: 12 },
  },
  {
    year: 2024,
    description: 'Schedule 2 line 1z adds 1+2+1+2+1+0+1 = 8. Add AMT of 1 for line 3. On line 21 the homebuyer repayment of 3, line 18 total of 1+2 and line 19 recapture of 2 give 8. Form 1040 adds 9 and 8 for 17 due.',
    inputs: { advance_premium_repayment: 100, new_vehicle_repayment: 200, used_vehicle_repayment: 100,
      epe_recapture_part_one: 200, excessive_payment: 100, other_tax_additions: 100,
      alternative_minimum_tax: 100, homebuyer_repayment: 300, hsa_distribution_tax: 100,
      remaining_taxes: 200, epe_recapture_part_two: 200 },
    schedule: { '1a': 1, '1b': 2, '1c': 1, '1d': 2, '1e': 1, '1y': 1, '1z': 8, 2: 1, 3: 9,
      10: 3, '17c': 1, '17z': 2, 18: 3, 19: 2, 21: 8 },
    expect: { 17: 9, 18: 9, 22: 9, 23: 8, 24: 17, 37: 17 },
  },
  {
    year: 2025,
    description: 'Schedule 2 additions of 2+1+1+1 and AMT of 1 yield 6 on line 3. Line 21 adds 2 of self-employment tax, 1 of investment tax and 1 on line 19. Form 1040 carries 6 and 4 for 10 due.',
    inputs: { additional_deductions: 0, epe_recapture_part_one: 200, excessive_payment: 100,
      excessive_payment_surcharge: 100, other_tax_additions: 100, alternative_minimum_tax: 100,
      self_employment_tax: 200, net_investment_tax: 100, epe_recapture_part_two: 100 },
    schedule: { '1d': 2, '1e': 1, '1f': 1, '1y': 1, '1z': 5, 2: 1, 3: 6, 4: 2, 12: 1, 19: 1, 21: 4 },
    expect: { 17: 6, 18: 6, 22: 6, 23: 4, 24: 10, 37: 10 },
  },
  {
    year: 2024,
    description: 'Line 20 is printed separately and never enters line 21. On Form 1040 a credit of 8 exhausts the 3 from Schedule 2 line 3 before adding 4 of other taxes, leaving 4 due.',
    inputs: { alternative_minimum_tax: 300, section_965_installment: 900, additional_medicare_tax: 400,
      other_nonrefundable_credits: 800 },
    schedule: { 2: 3, 3: 3, 11: 4, 20: 9, 21: 4 },
    expect: { 17: 3, 18: 3, 20: 8, 21: 8, 23: 4, 24: 4, 37: 4 },
  },
  {
    year: 2025,
    description: 'An unread 1f blocks 1z, 3 and the pre-credit tax. The blank 17a contributes zero to 18. The 2.50 on 17q rounds to 3 and flows through 21 to Form 1040 line 23, independently of unread line 20.',
    omit: ['excessive_payment_surcharge', 'section_965_installment'],
    inputs: { additional_deductions: 0, other_credit_recapture: 'blank', fund_line_24_interest: 250 },
    schedule: { '1f': 'unknown', '1z': 'unknown', 3: 'unknown', '17a': 'blank', '17q': 3, 18: 3, 20: 'unknown', 21: 3 },
    expect: { 17: 'unknown', 18: 'unknown', 22: 'unknown', 23: 3, 24: 'unknown',
      34: 'unknown', '35a': 'unknown', 37: 'unknown' },
  },
  {
    year: 2023,
    description: 'A missing line 6 blocks 7 and 21 even when 5 is confirmed blank. The independent 4 on line 1 still reaches Form 1040 lines 17, 18 and 22. Settlement remains unknown.',
    omit: ['wages_payroll_tax'],
    inputs: { alternative_minimum_tax: 400, tips_payroll_tax: 'blank' },
    schedule: { 1: 4, 3: 4, 5: 'blank', 6: 'unknown', 7: 'unknown', 21: 'unknown' },
    expect: { 17: 4, 18: 4, 22: 4, 23: 'unknown', 24: 'unknown', 34: 'unknown', '35a': 'unknown', 37: 'unknown' },
  },
  {
    year: 2023,
    description: 'The 2023 instructions on page 101 allow a negative Form 8978 adjustment on 17z. A completed adjustment of -2 reduces line 18 to -2. Adding 5 from line 8 leaves 3 on line 21 and Form 1040 lines 23, 24 and 37.',
    inputs: { tax_favored_account_tax: 500, remaining_taxes: -200 },
    schedule: { 8: 5, '17z': -2, 18: -2, 21: 3 },
    expect: { 23: 3, 24: 3, 37: 3 },
  },
  {
    year: 2023,
    description: 'Line 19 is reserved in 2023. A Form 4255 recapture on that line is not a valid input.',
    inputs: { epe_recapture_part_two: 100 },
    expectError: 'unexpected_input',
  },
  {
    year: 2025,
    description: 'The 2025 edition reserves line 10 and excludes homebuyer repayment from line 21.',
    inputs: { additional_deductions: 0, homebuyer_repayment: 100 },
    expectError: 'unexpected_input',
  },
  {
    year: 2024,
    description: 'Linked Form 1040 line 23 cannot be supplied directly even when its value agrees with Schedule 2.',
    inputs: { other_taxes: 0 },
    expectError: 'unexpected_input',
  },
  {
    year: 2023,
    each: 100,
    description: 'One dollar on every line. Line 3 adds lines 1 and 2, line 7 adds 5 and 6, and line 18 adds the 18 lines from 17a through 17z. Line 21 adds 4, 7 through 16 and 18, so 1+2+9+18 = 30. Line 20 is left out.',
    inputs: {},
    schedule: { 3: 2, 7: 2, 18: 18, 21: 30 },
    expect: { 17: 2, 18: 2, 22: 2, 23: 30, 24: 32, 37: 32 },
  },
  {
    year: 2024,
    each: 100,
    description: 'One dollar on every line. Line 1z adds the 7 lines from 1a through 1y, and line 3 adds 1. Line 21 adds 4, 7 through 16, 18 and 19, so 1+2+9+18+1 = 31. Line 20 is left out.',
    inputs: {},
    schedule: { '1z': 7, 3: 8, 7: 2, 18: 18, 21: 31 },
    expect: { 17: 8, 18: 8, 22: 8, 23: 31, 24: 39, 37: 39 },
  },
  {
    year: 2025,
    each: 100,
    description: 'One dollar on every line. As in 2024, but line 10 is reserved, so line 21 is 1+2+8+18+1 = 30.',
    inputs: { additional_deductions: 0 },
    schedule: { '1z': 7, 3: 8, 7: 2, 18: 18, 21: 30 },
    expect: { 17: 8, 18: 8, 22: 8, 23: 30, 24: 38, 37: 38 },
  },
  {
    year: 2026,
    description: 'AMT of 3 and a premium repayment of 2 give 5 on line 3. Section A adds 10 of self-employment tax, ' +
      '4 on 5, 6 of investment tax, 2 on 11 and the 7 on 13c for 29 on 15. Line 12 is left out. Section B adds 1+2 on 16c, ' +
      '8 on 17b, 5 on 18 and 3 on 19b for 19 on 20. Form 1040 takes 5 before credits and 48 after for 53.',
    inputs: { additional_deductions: 0, alternative_minimum_tax: 300, advance_premium_repayment: 200,
      self_employment_tax: 1000, tax_favored_distribution_tax: 400, net_investment_tax: 600,
      self_employment_medicare_tax: 200, section_965_installment: 90000, hsa_distribution_tax: 700,
      tips_payroll_tax: 100, wages_payroll_tax: 200, wage_medicare_tax: 800, excess_contribution_tax: 500,
      fund_line_24_interest: 300 },
    schedule: { '1a': 2, '1z': 2, 2: 3, 3: 5, 4: 10, 5: 4, 6: 6, 11: 2, 12: 900, '13c': 7, 14: 7, 15: 29,
      '16a': 1, '16b': 2, '16c': 3, '17b': 8, '17d': 8, 18: 5, '19b': 3, '19c': 3, 20: 19, 21: 48 },
    expect: { 17: 5, 18: 5, 22: 5, 23: 48, '24a': 53, '24c': 53, 37: 53 },
  },
  {
    year: 2026,
    each: 100,
    description: 'One dollar on every line. Line 14 adds the 16 lines from 13a through 13o and 13z. Line 15 adds ' +
      '4 through 11 and 14, so 8+16 = 24. Line 16c adds 2, 17d adds 3 and 19c adds 2. Line 20 adds 2+3+1+2 = 8 ' +
      'and line 21 is 32. Line 12 is left out.',
    inputs: { additional_deductions: 0 },
    schedule: { '1z': 7, 3: 8, 14: 16, 15: 24, '16c': 2, '17d': 3, '19c': 2, 20: 8, 21: 32 },
    expect: { 17: 8, 18: 8, 22: 8, 23: 32, '24a': 40, '24c': 40, 37: 40 },
  },
  {
    year: 2026,
    description: 'The 2026 form splits Form 5329 between lines 5 and 18. Reject the combined amount from line 8 of earlier editions.',
    inputs: { additional_deductions: 0, tax_favored_account_tax: 100 }, expectError: 'unexpected_input',
  },
  {
    year: 2026,
    description: 'The 2026 form splits Form 8959 between lines 11 and 17b. Reject the combined amount from line 11 of earlier editions.',
    inputs: { additional_deductions: 0, additional_medicare_tax: 100 }, expectError: 'unexpected_input',
  },
]
