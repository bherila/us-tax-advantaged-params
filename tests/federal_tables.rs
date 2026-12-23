#[path = "../rust/federal_tables.rs"]
pub mod tables;

#[test]
fn preserves_rate_boundaries_and_coverage() {
    // Revenue Procedure 2025-32 section 4.01, Table 2, and section 4.14.
    let hoh = tables::INCOME
        .iter()
        .find(|r| r.year == 2026 && r.filing == tables::Filing::Head)
        .unwrap();
    assert_eq!(hoh.standard, 24_150);
    assert_eq!(hoh.brackets[3], (Some(201_750), 2400));
    assert_eq!(hoh.brackets.last().unwrap().0, None);
    let old = tables::INCOME.iter().find(|r| r.year == 2013).unwrap();
    assert!(old.brackets.is_empty());
    assert!(old.gains.is_none());
    assert_eq!(tables::GAINS_BPS, [0, 1500, 2000]);
}

#[test]
fn preserves_medicare_and_life_expectancy_units() {
    let row = tables::MEDICARE.iter().find(|r| r.year == 2026).unwrap();
    assert_eq!(row.part_b_cents, 20_290);
    let penultimate = &row.tiers[row.tiers.len() - 2];
    assert!(penultimate.exclusive);
    assert_eq!(penultimate.joint, Some(750_000));
    assert!(!row.tiers[1].separate_applies);
    let (_, first, divisors) = tables::JOINT_TENTHS.iter().find(|r| r.0 == 90).unwrap();
    assert_eq!(divisors[usize::from(76 - *first)], 147);
    assert!(tables::UNIFORM_TENTHS.contains(&(72, 274)));
}
