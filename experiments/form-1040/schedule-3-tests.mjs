// Transcribed from Schedule 3 (2023 pages 1–2, 2024–2026 page 1).
// The elective payment comes from a different Form 3800 column starting in 2024.
const common = `1 foreign_tax_credit, 2 dependent_care_credit, 3 education_credits, 4 savers_credit,
  5a residential_clean_energy, 5b home_improvement_credit, 6a general_business_credit,
  6b prior_minimum_tax_credit, 6c nonrefundable_adoption_credit, 6d elderly_disabled_credit,
  6f clean_vehicle_credit, 6g mortgage_interest_credit, 6h dc_homebuyer_credit,
  6i qualified_electric_vehicle, 6j refueling_credit, 6k tax_credit_bonds, 6l partner_audit_credit,
  6m used_clean_vehicle_credit, 6z remaining_nonrefundable_credits, 7 other_credit_subtotal,
  8 other_nonrefundable_credits, 9 net_premium_credit, 10 extension_payment,
  11 excess_social_security_rrta, 12 fuel_tax_credit, 13a undistributed_gains_credit, 13b repayment_credit`
const end = '13d deferred_section_965, 13z other_refundable_amounts, 14 other_payment_subtotal, 15 other_payments'
const net = `${common}, 13c net_elective_payment, ${end}`
export const inventory = {
  2023: `${common}, 13c elective_payment, ${end}`,
  2024: net,
  2025: net,
  // 2026 reserves 5b and adds 13e.
  2026: net.replace(' 5b home_improvement_credit,', '').replace('13z ', '13e section_1062_liability, 13z '),
}
export const totals = ['7', '8', '14', '15']

export const cases = [
  {
    year: 2023,
    description: 'Schedule 3 line 7 adds 1+2 and line 8 adds 2+2+3. Line 14 adds 1+2 and line 15 adds 2+3. Form 1040 tax of 14 less 7 of credits and 5 of payments leaves 2 due.',
    inputs: { tax: 1400, foreign_tax_credit: 200, residential_clean_energy: 200, general_business_credit: 100,
      remaining_nonrefundable_credits: 200, net_premium_credit: 200, elective_payment: 100, other_refundable_amounts: 200 },
    schedule: { 1: 2, '5a': 2, '6a': 1, '6z': 2, 7: 3, 8: 7, 9: 2, '13c': 1, '13z': 2, 14: 3, 15: 5 },
    expect: { 16: 14, 18: 14, 20: 7, 21: 7, 22: 7, 24: 7, 31: 5, 32: 5, 33: 5, 37: 2 },
  },
  {
    year: 2024,
    description: 'Schedule 3 lines 5b and 6m round from 1.50 and 4.49 to 2 and 4, giving 6 on line 8. Line 15 adds 1 on 10 and 2 from net elective payment on 13c via 14. Form 1040 credits of 2+6 reduce tax of 10 to 2, leaving 1 of the 3 payments to refund.',
    inputs: { tax: 1000, child_and_other_dependent_credit: 200, home_improvement_credit: 150,
      used_clean_vehicle_credit: 449, extension_payment: 100, net_elective_payment: 200 },
    schedule: { '5b': 2, '6m': 4, 7: 4, 8: 6, 10: 1, '13c': 2, 14: 2, 15: 3 },
    expect: { 16: 10, 18: 10, 19: 2, 20: 6, 21: 8, 22: 2, 24: 2, 31: 3, 32: 3, 33: 3, 34: 1, '35a': 1 },
  },
  {
    year: 2025,
    description: 'Schedule 3 line 8 adds 1 and the nonrefundable adoption credit of 3. Line 14 adds 1+2+3, and 15 adds 2+6. Form 1040 line 30 separately supplies refundable adoption credit of 2. Payments of 2+8 less tax of 10−4 give a refund of 4.',
    inputs: { additional_deductions: 0, tax: 1000, refundable_adoption_credit: 200, foreign_tax_credit: 100,
      nonrefundable_adoption_credit: 300, excess_social_security_rrta: 200, undistributed_gains_credit: 100,
      repayment_credit: 200, other_refundable_amounts: 300 },
    schedule: { 1: 1, '6c': 3, 7: 3, 8: 4, 11: 2, '13a': 1, '13b': 2, '13z': 3, 14: 6, 15: 8 },
    expect: { 16: 10, 18: 10, 20: 4, 21: 4, 22: 6, 24: 6, 30: 2, 31: 8, 32: 10, 33: 10, 34: 4, '35a': 4 },
  },
  {
    year: 2024,
    description: 'Missing 6g leaves lines 7 and 8 unknown despite a blank 6h. A blank 13b leaves the independent 4 on line 12 intact. Form 1040 payments are 4 but tax and settlement remain unknown.',
    omit: ['mortgage_interest_credit'],
    inputs: { dc_homebuyer_credit: 'blank', repayment_credit: 'blank', fuel_tax_credit: 400 },
    schedule: { '6g': 'unknown', '6h': 'blank', 7: 'unknown', 8: 'unknown', 12: 4, '13b': 'blank', 15: 4 },
    expect: { 20: 'unknown', 21: 'unknown', 22: 'unknown', 24: 'unknown', 31: 4, 32: 4, 33: 4,
      34: 'unknown', '35a': 'unknown', 37: 'unknown' },
  },
  {
    year: 2025,
    description: 'Missing 13d blocks the payments transfer and settlement. The completed line 6l credit of 3 still reduces 5 of tax to 2.',
    omit: ['deferred_section_965'],
    inputs: { additional_deductions: 0, tax: 500, partner_audit_credit: 300 },
    schedule: { '6l': 3, 7: 3, 8: 3, '13d': 'unknown', 14: 'unknown', 15: 'unknown' },
    expect: { 16: 5, 18: 5, 20: 3, 21: 3, 22: 2, 24: 2, 31: 'unknown', 32: 'unknown', 33: 'unknown',
      34: 'unknown', '35a': 'unknown', 37: 'unknown' },
  },
  {
    year: 2023,
    description: '2023 line 13c uses Form 3800 column (i). Reject the later net amount from column (j).',
    inputs: { net_elective_payment: 100 }, expectError: 'unexpected_input',
  },
  {
    year: 2024,
    description: '2024 line 13c uses Form 3800 column (j). Reject the earlier input from column (i).',
    inputs: { elective_payment: 100 }, expectError: 'unexpected_input',
  },
  {
    year: 2025,
    description: 'Line 6l takes a completed credit from the worksheet. Reject a raw negative adjustment even if it would round to zero.',
    inputs: { additional_deductions: 0, partner_audit_credit: -1 }, expectError: 'invalid_input',
  },
  {
    year: 2025,
    description: 'Form 1040 line 20 copies Schedule 3 line 8. A direct amount cannot override this transfer.',
    inputs: { additional_deductions: 0, other_nonrefundable_credits: 0 }, expectError: 'unexpected_input',
  },
  {
    year: 2023,
    description: 'Form 1040 line 31 copies Schedule 3 line 15. A direct amount cannot override this transfer.',
    inputs: { other_payments: 0 }, expectError: 'unexpected_input',
  },
  {
    year: 2023,
    each: 100,
    description: 'One dollar on every line. Line 7 adds the 13 lines from 6a through 6z, leaving out reserved 6e. Line 8 adds 1 through 4, 5a, 5b and 7, so 6+13 = 19. Line 14 adds the 5 lines from 13a through 13z, and line 15 adds 9 through 12. Tax of 100 less 19 and 9 leaves 72 due.',
    inputs: { tax: 10000 },
    schedule: { 7: 13, 8: 19, 14: 5, 15: 9 },
    expect: { 16: 100, 18: 100, 20: 19, 21: 19, 22: 81, 24: 81, 31: 9, 32: 9, 33: 9, 37: 72 },
  },
  {
    year: 2024,
    each: 100,
    description: 'One dollar on every line. Line 7 adds the 13 lines from 6a through 6z, leaving out reserved 6e. Line 8 adds 1 through 4, 5a, 5b and 7, so 6+13 = 19. Line 14 adds the 5 lines from 13a through 13z, and line 15 adds 9 through 12. Tax of 100 less 19 and 9 leaves 72 due.',
    inputs: { tax: 10000 },
    schedule: { 7: 13, 8: 19, 14: 5, 15: 9 },
    expect: { 16: 100, 18: 100, 20: 19, 21: 19, 22: 81, 24: 81, 31: 9, 32: 9, 33: 9, 37: 72 },
  },
  {
    year: 2025,
    each: 100,
    description: 'One dollar on every line. Line 7 adds the 13 lines from 6a through 6z, leaving out reserved 6e. Line 8 adds 1 through 4, 5a, 5b and 7, so 6+13 = 19. Line 14 adds the 5 lines from 13a through 13z, and line 15 adds 9 through 12. Tax of 100 less 19 and 9 leaves 72 due.',
    inputs: { tax: 10000, additional_deductions: 0 },
    schedule: { 7: 13, 8: 19, 14: 5, 15: 9 },
    expect: { 16: 100, 18: 100, 20: 19, 21: 19, 22: 81, 24: 81, 31: 9, 32: 9, 33: 9, 37: 72 },
  },
  {
    year: 2026,
    description: 'Line 8 adds 2 of foreign tax credit, 3 on 5a and 1 on 6b for 6. Line 14 adds 1 on 13c and 8 on 13e for 9, and line 15 adds 4 on 10 for 13. ' +
      'Tax of 20 less 6 leaves 14 on 24a. The first installment of 2 on 24b makes 16, and 13 of payments leave 3 due.',
    inputs: { additional_deductions: 0, tax: 2000, section_1062_installment: 200, foreign_tax_credit: 200,
      residential_clean_energy: 300, prior_minimum_tax_credit: 100, extension_payment: 400,
      net_elective_payment: 100, section_1062_liability: 800 },
    schedule: { 1: 2, '5a': 3, '6b': 1, 7: 1, 8: 6, 10: 4, '13c': 1, '13e': 8, 14: 9, 15: 13 },
    expect: { 16: 20, 18: 20, 20: 6, 21: 6, 22: 14, '24a': 14, '24b': 2, '24c': 16, 31: 13, '32a': 13, '32c': 13, 33: 13, 37: 3 },
  },
  {
    year: 2026,
    each: 100,
    description: 'One dollar on every line. Line 7 adds the 13 lines from 6a through 6z, leaving out reserved 6e. ' +
      'Line 8 adds 1 through 4, 5a and 7, so 5+13 = 18. Line 14 adds the 6 lines from 13a through 13z, and line 15 adds ' +
      '9 through 12 for 10. Tax of 100 less 18 and 10 leaves 72 due.',
    inputs: { tax: 10000, additional_deductions: 0 },
    schedule: { 7: 13, 8: 18, 14: 6, 15: 10 },
    expect: { 16: 100, 18: 100, 20: 18, 21: 18, 22: 82, '24a': 82, '24c': 82, 31: 10, '32a': 10, '32c': 10, 33: 10, 37: 72 },
  },
  {
    year: 2026,
    description: 'Line 5b is reserved in 2026.',
    inputs: { additional_deductions: 0, home_improvement_credit: 100 }, expectError: 'unexpected_input',
  },
]
