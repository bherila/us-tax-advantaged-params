#[path = "../rust/state_tables.rs"]
pub mod tables;

#[test]
fn parameters_preserve_units_and_do_not_invent_a_year() {
    // CA Schedule Y, CO Individual Income Tax Guide parts 2 and 3, IL-700-T,
    // NJ rate schedule A and NY Tax Law §601(a)(1)(viii).
    assert_eq!(tables::CA_2026_JOINT[5], (150_394, 93_000));
    assert_eq!(tables::brackets("CA", 2027, "single"), None);
    assert_eq!(tables::brackets("CO", 2026, "all").unwrap(), [(0, 44_000)]);
    assert_eq!(tables::brackets("CO", 2027, "all").unwrap()[3], (500_000, 74_000));
    assert_eq!(tables::values("CO", 2026, "deductionAddback").unwrap(), [300_000, 1_000, 2_000]);
    assert_eq!(tables::values("CO", 2027, "educationLimit").unwrap(), [29_400, 44_000]);
    assert_eq!(tables::values("IL", 2027, "exemptions").unwrap()[0], 3025);
    assert_eq!(tables::values("NJ", 2026, "singleSubtractCents").unwrap()[3], 149_250);
    assert_eq!(tables::values("NY", 2027, "printedBases.joint").unwrap()[1], 652);
    assert_eq!(tables::values("NY", 2027, "standardDeduction").unwrap()[1], 16_050);
    assert_eq!(tables::brackets("NY", 2027, "other"), None);
}

#[test]
fn withholding_estimate_is_distinct_from_an_annual_or_missing_row() {
    let next = tables::metadata("IL", 2027).unwrap();
    assert_eq!(next.basis, Some("withholding"));
    assert!(next.sources.contains(&"ilWithholding"));
    assert_eq!(tables::metadata("IL", 2026).unwrap().basis, None);
    assert_eq!(tables::metadata("IL", 2028), None);
}
