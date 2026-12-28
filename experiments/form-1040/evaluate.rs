use crate::catalog::{lookup, Op, Row};

pub type Value = Result<i64, &'static str>;
type Printed = (&'static str, &'static str, Value);

/// Input amounts are integer cents. Output amounts are whole dollars.
pub fn evaluate(
    year: u16,
    revision: &str,
    inputs: &[(&str, Value)],
) -> Result<Vec<Printed>, &'static str> {
    let rows = lookup(year, revision).ok_or("unsupported_edition")?;
    for (i, &(name, value)) in inputs.iter().enumerate() {
        if !rows.iter().any(|r| r.1 == name && matches!(r.2, Op::Input)) {
            return Err("unexpected_input");
        }
        if inputs[..i].iter().any(|arg| arg.0 == name) {
            return Err("invalid_input");
        }
        match value {
            Ok(cents) if cents.unsigned_abs() <= 1_000_000_000_000 => (),
            Err("blank" | "unknown" | "unsupported" | "inapplicable") => (),
            _ => return Err("invalid_input"),
        }
    }
    let mut result: Vec<Printed> = Vec::new();
    for &Row(line, key, ref op, refs) in rows {
        let amount = match op {
            Op::Input => inputs
                .iter()
                .find(|arg| arg.0 == key)
                .map_or(Err("unknown"), |arg| arg.1)
                .map(|cents| cents.signum() * ((cents.abs() + 50) / 100)),
            Op::Copy => result[refs[0]].2,
            _ => {
                // A line that was read and is blank adds nothing. Every other status blocks the total.
                let args: Result<Vec<i64>, _> = refs
                    .iter()
                    .map(|&i| match result[i].2 {
                        Err("blank") => Ok(0),
                        value => value,
                    })
                    .collect();
                args.map_err(|_| "unknown").map(|values| match op {
                    Op::Sum => values.iter().sum(),
                    Op::Subtract => values[0] - values[1],
                    Op::PositiveDifference => (values[0] - values[1]).max(0),
                    _ => unreachable!(),
                })
            }
        };
        result.push((line, key, amount));
    }
    Ok(result)
}
