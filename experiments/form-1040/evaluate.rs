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
    let mut result: Vec<Printed> = rows
        .iter()
        .map(|row| (row.0, row.1, Err("unknown")))
        .collect();
    for (i, &(name, value)) in inputs.iter().enumerate() {
        let pos = rows
            .iter()
            .position(|r| r.1 == name && r.3.is_empty())
            .ok_or("unexpected_input")?;
        if inputs[..i].iter().any(|arg| arg.0 == name) {
            return Err("invalid_input");
        }
        result[pos].2 = match value {
            Ok(cents) if cents < 0 && matches!(rows[pos].2, Op::NonnegativeInput) => {
                return Err("invalid_input")
            }
            Ok(cents) if cents.unsigned_abs() <= 1_000_000_000_000 => {
                Ok(cents.signum() * ((cents.abs() + 50) / 100))
            }
            Err("blank" | "unknown" | "unsupported" | "inapplicable") => value,
            _ => return Err("invalid_input"),
        };
    }
    for (i, Row(_, _, op, refs)) in rows.iter().enumerate() {
        if refs.is_empty() {
            continue;
        }
        if matches!(op, Op::Copy) {
            result[i].2 = result[refs[0]].2;
            continue;
        }
        let Ok(args) = refs
            .iter()
            .map(|&j| match result[j].2 {
                Err("blank") => Ok(0),
                value => value,
            })
            .collect::<Result<Vec<_>, _>>()
        else {
            continue;
        };
        result[i].2 = match op {
            Op::Sum => Ok(args.iter().sum()),
            Op::Subtract => Ok(args[0] - args[1]),
            Op::PositiveDifference => {
                let (last, rest) = args.split_last().unwrap();
                Ok((rest.iter().sum::<i64>() - last).max(0))
            }
            Op::AllocatedRemainder => {
                let available = (args[0] - args[1]).max(0);
                if args[2] > available {
                    Err("invalid_allocation")
                } else {
                    Ok(available - args[2])
                }
            }
            _ => unreachable!(),
        };
    }
    Ok(result)
}
