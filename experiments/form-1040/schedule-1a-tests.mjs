// Independent transcription of the Schedule 1-A dollar lines.
// 2025: line 22 uses column (iii). Lines 11, 19 and 28 are counts.
// 2026: lines 4a–e use column (v), 6a–e column (xiii), 16a–e column (iii), 18a–e column (iv)
// and 28a–b column (iii). Lines 13, 25 and 34 are counts.
export const inventory = {
  2025: `1 adjusted_gross_income, 2a pr_income_addback, 2b foreign_income_addback,
    2c foreign_housing_addback, 2d territory_income_addback, 2e schedule_1a_addbacks,
    3 schedule_1a_magi, 4a w2_tips, 4b form_4137_tips, 4c employee_tips, 5 business_tips,
    6 qualified_tips, 7 capped_tips, 8 schedule_1a_magi, 9 tips_threshold, 10 tips_difference,
    12 tips_reduction, 13 tips_deduction, 14a w2_overtime, 14b other_overtime, 14c qualified_overtime,
    15 capped_overtime, 16 schedule_1a_magi, 17 overtime_threshold, 18 overtime_difference,
    20 overtime_reduction, 21 overtime_deduction, 22a vehicle_a_interest, 22b vehicle_b_interest,
    23 qualified_vehicle_interest, 24 capped_vehicle_interest, 25 schedule_1a_magi,
    26 vehicle_threshold, 27 vehicle_difference, 29 vehicle_reduction, 30 vehicle_deduction,
    31 schedule_1a_magi, 32 senior_threshold, 33 senior_difference, 34 senior_reduction,
    35 senior_amount, 36a senior_taxpayer, 36b senior_spouse, 37 senior_deduction, 38 additional_deductions`,
  2026: `1 adjusted_gross_income, 2a pr_income_addback, 2b foreign_income_addback,
    2c foreign_housing_addback, 2d territory_income_addback, 2e schedule_1a_addbacks, 3 schedule_1a_magi,
    4a employer_a_tips, 4b employer_b_tips, 4c employer_c_tips, 4d employer_d_tips, 4e employer_e_tips,
    5 employee_tips, 6a business_a_tips, 6b business_b_tips, 6c business_c_tips, 6d business_d_tips,
    6e business_e_tips, 7 business_tips, 8 qualified_tips, 9 capped_tips, 10 schedule_1a_magi,
    11 tips_threshold, 12 tips_difference, 14 tips_reduction, 15 tips_deduction,
    16a employer_a_overtime, 16b employer_b_overtime, 16c employer_c_overtime, 16d employer_d_overtime,
    16e employer_e_overtime, 17 w2_overtime, 18a business_a_overtime, 18b business_b_overtime,
    18c business_c_overtime, 18d business_d_overtime, 18e business_e_overtime, 19 other_overtime,
    20 qualified_overtime, 21 capped_overtime, 22 schedule_1a_magi, 23 overtime_threshold,
    24 overtime_difference, 26 overtime_reduction, 27 overtime_deduction, 28a vehicle_a_interest,
    28b vehicle_b_interest, 29 qualified_vehicle_interest, 30 capped_vehicle_interest, 31 schedule_1a_magi,
    32 vehicle_threshold, 33 vehicle_difference, 35 vehicle_reduction, 36 vehicle_deduction,
    37 schedule_1a_magi, 38 senior_threshold, 39 senior_difference, 40 senior_reduction, 41 senior_amount,
    42a senior_taxpayer, 42b senior_spouse, 43 senior_deduction, 44 additional_deductions`,
}
const totals2025 = [
  '1', '2e', '3', '6', '8', '10', '13', '14c', '16', '18', '21',
  '23', '25', '27', '30', '31', '33', '37', '38',
]
const totals2026 = [
  '1', '2e', '3', '5', '7', '8', '10', '12', '15', '17', '19', '20', '22', '24', '27',
  '29', '31', '33', '36', '37', '39', '43', '44',
]
export const totals = year => year === 2026 ? totals2026 : totals2025

export const cases = [
  {
    year: 2025,
    description: 'Form 1040 AGI 105 plus 1 excluded dollar gives 106 on 3 and all four copies. ' +
      'Subtract supplied thresholds on 10, 18, 27 and 33. With supplied caps and zero reductions, ' +
      '3 of tips, 4 of overtime and 2 of interest give 9 on 38 and 13b. Deduct 20 + 9 to leave 76.',
    inputs: {
      wages_w2: 10500, deduction: 2000, pr_income_addback: 100,
      w2_tips: 300, employee_tips: 300, capped_tips: 300, tips_threshold: 15000000,
      w2_overtime: 400, capped_overtime: 400, overtime_threshold: 15000000,
      vehicle_a_interest: 200, capped_vehicle_interest: 200, vehicle_threshold: 10000000,
      senior_threshold: 7500000,
    },
    schedule: {
      1: 105, '2a': 1, '2e': 1, 3: 106, '4a': 3, '4c': 3, 6: 3, 7: 3, 8: 106, 9: 150000,
      10: -149894, 13: 3, '14a': 4, '14c': 4, 15: 4, 16: 106, 17: 150000, 18: -149894,
      21: 4, '22a': 2, 23: 2, 24: 2, 25: 106, 26: 100000, 27: -99894, 30: 2,
      31: 106, 32: 75000, 33: -74894, 38: 9,
    },
    expect: {
      '1a': 105, '1z': 105, 9: 105, '11a': 105, '11b': 105, '12e': 20, '13b': 9, 14: 29, 15: 76,
    },
  },
  {
    year: 2025,
    description: 'Wages of 150999.50 round to 151000 on 11b and the import on 1. ' +
      'External worksheets supply the reductions. One 1000 increment costs 100 for tips and overtime, ' +
      'so 60 floors to zero and 300 + 100 falls to 300. The 51 vehicle increments cost 10200, ' +
      'exhausting 40 + 10 of interest. Six percent of 76000 is 4560, leaving 1440 for one eligible senior. ' +
      'Line 38 is 300 + 1440 = 1740, leaving 149260 taxable.',
    inputs: {
      wages_w2: 15099950, w2_tips: 6000, employee_tips: 6000, capped_tips: 6000,
      tips_threshold: 15000000, tips_reduction: 10000,
      w2_overtime: 30000, other_overtime: 10000, capped_overtime: 40000,
      overtime_threshold: 15000000, overtime_reduction: 10000,
      vehicle_a_interest: 4000, vehicle_b_interest: 1000, capped_vehicle_interest: 5000,
      vehicle_threshold: 10000000, vehicle_reduction: 1020000,
      senior_threshold: 7500000, senior_reduction: 456000, senior_amount: 144000,
      senior_taxpayer: 144000, senior_spouse: 'blank',
    },
    schedule: {
      1: 151000, 3: 151000, '4a': 60, '4c': 60, 6: 60, 7: 60, 8: 151000, 9: 150000, 10: 1000,
      12: 100, '14a': 300, '14b': 100, '14c': 400, 15: 400, 16: 151000, 17: 150000, 18: 1000,
      20: 100, 21: 300, '22a': 40, '22b': 10, 23: 50, 24: 50, 25: 151000, 26: 100000, 27: 51000,
      29: 10200, 31: 151000, 32: 75000, 33: 76000, 34: 4560, 35: 1440,
      '36a': 1440, '36b': 'blank', 37: 1440, 38: 1740,
    },
    expect: {
      '1a': 151000, '1z': 151000, 9: 151000, '11a': 151000, '11b': 151000,
      '13b': 1740, 14: 1740, 15: 149260,
    },
  },
  {
    year: 2025,
    description: 'For two eligible seniors, 149996 minus 2 yields 149994 on both AGI lines. ' +
      'Addbacks 1 + 2 + 3 give 150000 on 3, at the supplied joint senior threshold. ' +
      'Two completed shares of 6000 yield 12000 on 37, 38 and 13b, leaving 137994 taxable.',
    inputs: {
      wages_w2: 14999600, adjustments: 200, foreign_income_addback: 100,
      foreign_housing_addback: 200, territory_income_addback: 300, tips_threshold: 30000000,
      overtime_threshold: 30000000, vehicle_threshold: 20000000, senior_threshold: 15000000,
      senior_amount: 600000, senior_taxpayer: 600000, senior_spouse: 600000,
    },
    schedule: {
      1: 149994, '2b': 1, '2c': 2, '2d': 3, '2e': 6, 3: 150000, 8: 150000, 9: 300000, 10: -150000,
      16: 150000, 17: 300000, 18: -150000, 25: 150000, 26: 200000, 27: -50000,
      31: 150000, 32: 150000, 35: 6000, '36a': 6000, '36b': 6000, 37: 12000, 38: 12000,
    },
    expect: {
      '1a': 149996, '1z': 149996, 9: 149996, 10: 2, '11a': 149994, '11b': 149994,
      '13b': 12000, 14: 12000, 15: 137994,
    },
  },
  {
    year: 2025,
    description: 'An unread cap on 7 blocks 13 and 38 even though the uncapped employee tips on 6 ' +
      'are known. The transfer keeps 1040 deductions and taxable income unknown.',
    inputs: { employee_tips: 400, tips_reduction: 'blank' },
    omit: ['capped_tips'],
    schedule: { '4c': 4, 6: 4, 7: 'unknown', 12: 'blank', 13: 'unknown', 38: 'unknown' },
    expect: { '13b': 'unknown', 14: 'unknown', 15: 'unknown' },
  },
  {
    year: 2025,
    description: 'An unread 1040 adjustment blocks AGI, its copy to Schedule 1-A and all four ' +
      'differences from line 3. Externally supplied zero deductions still total zero.',
    inputs: { adjustments: 'unknown' },
    schedule: {
      1: 'unknown', 3: 'unknown', 8: 'unknown', 10: 'unknown', 16: 'unknown', 18: 'unknown',
      25: 'unknown', 27: 'unknown', 31: 'unknown', 33: 'unknown',
    },
    expect: { 10: 'unknown', '11a': 'unknown', '11b': 'unknown', 15: 'unknown' },
  },
  {
    year: 2025, description: 'Line 1 must come from Form 1040 line 11b.',
    inputs: { adjusted_gross_income: 100 }, expectError: 'unexpected_input',
  },
  {
    year: 2025, description: 'A supplied deduction cannot override the linked line 38.',
    inputs: { additional_deductions: 100 }, expectError: 'unexpected_input',
  },
  {
    year: 2025, description: 'A negative cent of reduction cannot increase the deduction or round away.',
    inputs: { tips_reduction: -1 }, expectError: 'invalid_input',
  },
  {
    year: 2025,
    description: 'Employee and business tips of 3+2 give 5 on line 6. With a reduction of 1, line 13 is 4. ' +
      'An overtime reduction of 2 exceeds the 1 on line 15, so line 21 is zero rather than −1.',
    inputs: { employee_tips: 300, business_tips: 200, capped_tips: 500, tips_reduction: 100,
      capped_overtime: 100, overtime_reduction: 200 },
    schedule: { '4c': 3, 5: 2, 6: 5, 7: 5, 12: 1, 13: 4, 15: 1, 20: 2, 38: 4 },
    expect: { '13b': 4, 14: 4 },
  },
  {
    year: 2026,
    description: 'Tips of 1+2 from two employers give 3 on 5, and 4 from a business gives 7 on 8. ' +
      'Overtime of 5+6 on 17 and 8 on 19 gives 19 on 20. Interest of 9+10 gives 19 on 29. ' +
      'AGI of 160 plus 2 of excluded income gives 162 on 3 and all four copies. After reductions of 1, 2 and 3 ' +
      'the deductions are 6, 17 and 16. With 50 for one senior, 44 and Form 1040 line 13a are 89, leaving 71.',
    inputs: {
      wages_w2: 16000, pr_income_addback: 200, employer_a_tips: 100, employer_e_tips: 200, business_b_tips: 400,
      capped_tips: 700, tips_threshold: 15000, tips_reduction: 100,
      employer_a_overtime: 500, employer_c_overtime: 600, business_d_overtime: 800, capped_overtime: 1900,
      overtime_threshold: 30000, overtime_reduction: 200, vehicle_a_interest: 900, vehicle_b_interest: 1000,
      capped_vehicle_interest: 1900, vehicle_threshold: 10000, vehicle_reduction: 300,
      senior_threshold: 7500, senior_reduction: 500, senior_amount: 5000, senior_taxpayer: 5000,
    },
    schedule: {
      1: 160, '2a': 2, '2e': 2, 3: 162, '4a': 1, '4e': 2, 5: 3, '6b': 4, 7: 4, 8: 7, 9: 7, 10: 162, 11: 150,
      12: 12, 14: 1, 15: 6, '16a': 5, '16c': 6, 17: 11, '18d': 8, 19: 8, 20: 19, 21: 19, 22: 162, 23: 300,
      24: -138, 26: 2, 27: 17, '28a': 9, '28b': 10, 29: 19, 30: 19, 31: 162, 32: 100, 33: 62, 35: 3, 36: 16,
      37: 162, 38: 75, 39: 87, 40: 5, 41: 50, '42a': 50, 43: 50, 44: 89,
    },
    expect: { '1a': 160, '1z': 160, 9: 160, '11a': 160, '11b': 160, '13a': 89, 14: 89, 15: 71 },
  },
  {
    year: 2026,
    each: 100,
    description: 'One dollar on every supplied line. AGI is zero, so four addbacks give 4 on 3 and on each copy, ' +
      'and every difference from a threshold of 1 is 3. Lines 5, 7, 17 and 19 each add five rows, so 8 and 20 are 10. ' +
      'Line 29 adds two. Each capped amount less its reduction is zero, and 43 adds two shares for 2 on 44.',
    inputs: {},
    schedule: {
      1: 0, '2e': 4, 3: 4, 5: 5, 7: 5, 8: 10, 10: 4, 12: 3, 15: 0, 17: 5, 19: 5, 20: 10, 22: 4, 24: 3, 27: 0,
      29: 2, 31: 4, 33: 3, 36: 0, 37: 4, 39: 3, 43: 2, 44: 2,
    },
    expect: { '13a': 2, 14: 2 },
  },
  {
    year: 2026,
    description: 'Line 4c holds the third employer in 2026, not the completed employee total of 2025. ' +
      'The total on line 5 is calculated and cannot be supplied.',
    inputs: { employee_tips: 100 }, expectError: 'unexpected_input',
  },
]
