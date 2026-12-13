use parity_core::{Domain, Value};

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

pub(super) fn binding<'a>(pairs: &mut &'a str, name: &str) -> Option<&'a str> {
    let (pair, rest) = pairs.trim_start().strip_prefix('(')?.split_once(')')?;
    let mut parts = pair.split_ascii_whitespace();
    if parts.next()? != name {
        return None;
    }
    let value = parts.next()?;
    *pairs = rest;
    parts.next().is_none().then_some(value)
}
