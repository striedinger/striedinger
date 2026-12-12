use parity_core::{Domain, Value};

/// Accept exactly the ordered get-value response for the emitted SMT input declarations.
pub(super) fn model(text: &str, domains: &[Domain]) -> Option<Vec<Value>> {
    let rest = text.strip_prefix("sat\n(:reason-unknown \"\")")?.trim();
    if domains.is_empty() {
        return rest.is_empty().then(Vec::new);
    }
    let mut pairs = rest.strip_prefix('(')?.strip_suffix(')')?;
    let mut inputs = Vec::with_capacity(domains.len());
    for (index, domain) in domains.iter().enumerate() {
        let bits = binding(&mut pairs, &format!("r{index}"))?.strip_prefix("#x")?;
        let tag = binding(&mut pairs, &format!("test{index}"))?.strip_prefix("#b")?;
        if bits.len() != 16
            || !bits.bytes().all(|b| b.is_ascii_hexdigit())
            || tag.len() != domain.selector_width()
            || !tag.bytes().all(|b| matches!(b, b'0' | b'1'))
        {
            return None;
        }
        inputs.push(domain.decode_model(
            u64::from_str_radix(bits, 16).ok()?,
            u64::from_str_radix(tag, 2).ok()?,
        )?);
    }
    pairs.trim().is_empty().then_some(inputs)
}

fn binding<'a>(pairs: &mut &'a str, name: &str) -> Option<&'a str> {
    let (pair, rest) = pairs.trim_start().strip_prefix('(')?.split_once(')')?;
    let mut parts = pair.split_ascii_whitespace();
    if parts.next()? != name {
        return None;
    }
    let value = parts.next()?;
    *pairs = rest;
    parts.next().is_none().then_some(value)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn mixed_input_widths_and_special_values() {
        let text = "sat\n(:reason-unknown \"\")\n((r0 #x8000000000000000) (test0 #b00)
            (r1 #x0000000000000000) (test1 #b1)
            (r2 #x0000000000000001) (test2 #b01)
            (r3 #x0000000000000000) (test3 #b1))\n";
        assert_eq!(
            model(
                text,
                &[
                    Domain::Modeled,
                    Domain::NumberUndefined,
                    Domain::Modeled,
                    Domain::Boolean
                ]
            ),
            Some(vec![
                Value::Number(1 << 63),
                Value::Undefined,
                Value::Boolean(true),
                Value::Boolean(true)
            ])
        );
        assert_eq!(model("sat\n(:reason-unknown \"\")\n", &[]), Some(vec![]));
        assert_eq!(model(text, &[]), None);
    }

    #[test]
    fn malformed_models_fail_closed() {
        let valid = "sat\n(:reason-unknown \"\")\n((r0 #x4045000000000000) (test0 #b00))";
        for (from, to) in [
            ("r0", "r1"),
            ("test0", "r0"),
            ("test0", "test1"),
            ("#b00", "#b0"),
            ("#b00", "#b000"),
            ("#b00", "#b+0"),
            ("#b00", "#b02"),
            ("#b00", "#x00"),
            ("#x4045", "#x045"),
            ("#x4045", "#x+045"),
            ("#x4045", "#b4045"),
            ("#b00", "#b00 #b01"),
            ("sat\n", "sat\nunsat\n"),
            ("(:reason-unknown \"\")", ""),
            ("#b00))", "#b00)"),
            ("#b00))", "#b00)) error"),
        ] {
            assert_eq!(
                model(&valid.replace(from, to), &[Domain::Modeled]),
                None,
                "{from} -> {to}"
            );
        }
        assert_eq!(model(valid, &[Domain::Number]), None);
    }
}
