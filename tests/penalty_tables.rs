#[path = "../rust/penalty_tables.rs"]
pub mod tables;

fn rate(jurisdiction: &str, kind: &str, date: &str) -> Option<i64> {
    let periods = tables::interest(jurisdiction, kind)?;
    periods.iter().find(|(from, through, _)| *from <= date && date <= *through).map(|row| row.2)
}

#[test]
fn rates_follow_each_authority_and_stop_where_it_stops() {
    // IRS quarterly rates; FTB and IDOR rate pages; NJ TB-21(R); NY quarterly rates; CO Tax Topics; WA rate tables.
    assert_eq!(rate("US", "underpayment", "2026-06-30"), Some(600));
    assert_eq!(rate("US", "underpayment", "2027-04-01"), None);
    assert_eq!(rate("CA", "underpayment", "2027-06-30"), Some(700));
    assert_eq!(rate("IL", "underpayment", "2024-02-29"), Some(800));
    assert_eq!(rate("NJ", "underpayment", "2023-07-01"), Some(1125));
    assert_eq!(rate("NY", "underpayment", "2024-12-31"), Some(1050));
    assert_eq!(rate("CO", "discounted", "2026-04-15"), Some(800));
    assert_eq!(rate("WA", "underpayment", "2026-05-01"), Some(600));
    assert_eq!(tables::interest("TX", "underpayment"), None);
}

#[test]
fn rules_keep_their_units_and_do_not_invent_a_year() {
    assert_eq!(tables::values("estimatedTax", "NJ", "editions.2025.multiplierBps").unwrap(), [180, 270, 360, 250]);
    assert_eq!(tables::values("estimatedTax", "NJ", "editions.2027.multiplierBps"), None);
    assert_eq!(tables::values("estimatedTax", "NY", "editions.2026.fullPeriodFactors").unwrap()[0], 1420);
    assert_eq!(tables::values("latePayment", "IL", "lateBps").unwrap(), [200, 1000]);
    assert_eq!(tables::values("lateFiling", "US", "minimumByDueYear.2026").unwrap(), [525]);
    assert_eq!(tables::values("estimatedTax", "WA", "minimumTax"), None);
    assert_eq!(tables::postponed_due_date(2020), Some("2021-05-17"));
    assert_eq!(tables::postponed_due_date(2021), None);
}
