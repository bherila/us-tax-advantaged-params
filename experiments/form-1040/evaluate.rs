use crate::catalog::{lookup, Attachment, Op, Row};

pub type Value = Result<i64, &'static str>;
type Printed = (&'static str, &'static str, Value);

/// Input amounts are integer cents. Output amounts are whole dollars.
pub fn evaluate<'a>(
    year: u16,
    revision: &str,
    inputs: &[(&str, Value)],
    attachments: impl IntoIterator<Item = Attachment<'a>>,
) -> Result<Vec<Printed>, &'static str> {
    let selected: Vec<_> = attachments.into_iter().collect();
    let (rows, order) = lookup(year, revision, &selected).ok_or("unsupported_edition")?;
    let mut result: Vec<Printed> = rows
        .iter()
        .map(|row| (row.0, row.1, Err("unknown")))
        .collect();
    for (i, &(name, value)) in inputs.iter().enumerate() {
        let pos = rows
            .iter()
            .position(|r| r.1 == name && (r.3.is_empty() || matches!(r.2, Op::SumOrSupplied)))
            .ok_or("unexpected_input")?;
        if inputs[..i].iter().any(|arg| arg.0 == name) {
            return Err("invalid_input");
        }
        result[pos].2 = match value {
            Ok(cents)
                if cents < 0
                    && matches!(rows[pos].2, Op::NonnegativeInput | Op::SumOrSupplied) =>
            {
                return Err("invalid_input")
            }
            Ok(cents) if cents > 0 && matches!(rows[pos].2, Op::NonpositiveInput) => {
                return Err("invalid_input")
            }
            Ok(cents) if cents.unsigned_abs() <= 1_000_000_000_000 => {
                Ok(cents.signum() * ((cents.abs() + 50) / 100))
            }
            Err("blank" | "unknown" | "unsupported" | "inapplicable") => value,
            _ => return Err("invalid_input"),
        };
    }
    for &i in order {
        let Row(_, _, op, refs) = rows[i];
        if matches!(op, Op::Copy) {
            result[i].2 = result[refs[0]].2;
            continue;
        }
        if matches!(op, Op::SumOrSupplied) && result[i].2 != Err("unknown") {
            // Keep a supplied total. Its parts must be unknown, so that nothing is counted twice.
            if refs.iter().any(|&j| result[j].2 != Err("unknown")) {
                return Err("unexpected_input");
            }
            continue;
        }
        let Ok(args) = refs
            .iter()
            .map(|&j| amount(result[j].2))
            .collect::<Result<Vec<_>, _>>()
        else {
            continue;
        };
        result[i].2 = match op {
            Op::Sum | Op::SumOrSupplied => Ok(args.iter().sum()),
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

fn amount(value: Value) -> Value {
    match value {
        Err("blank") => Ok(0),
        other => other,
    }
}

/// Compare a reading in whole dollars without using it in the calculation.
pub fn compare(calculated: Value, reported: Value) -> &'static str {
    match (amount(calculated), amount(reported)) {
        (Ok(a), Ok(b)) if a == b => "match",
        (Ok(_), Ok(_)) => "difference",
        _ => "review",
    }
}
