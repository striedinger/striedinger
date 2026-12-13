use super::{HostChange, Literal, Props};
use std::fmt::Write;

pub(super) struct Config(Option<Vec<(String, Option<String>)>>);

impl Config {
    pub(super) fn from_props(props: Option<&Props<'_>>) -> Self {
        Self(props.map(|fields| {
            fields
                .iter()
                .map(|(key, value)| {
                    let role = if *key == "role" {
                        Literal::read(value).map(|s| s.value)
                    } else {
                        None
                    };
                    ((*key).to_owned(), role)
                })
                .collect()
        }))
    }

    fn write(&self, out: &mut String) {
        let Some(fields) = &self.0 else {
            out.push_str("none");
            return;
        };
        out.push_str("some [");
        for (index, (key, value)) in fields.iter().enumerate() {
            if index != 0 {
                out.push_str(", ");
            }
            out.push('(');
            symbol(key, out);
            if let Some(v) = value {
                out.push_str(", some ");
                symbol(v, out);
            } else {
                out.push_str(", none");
            }
            out.push(')');
        }
        out.push(']');
    }
}

fn symbol(value: &str, out: &mut String) {
    out.push_str("0x01");
    for byte in value.bytes() {
        write!(out, "{byte:02x}").expect("write to String");
    }
}

impl HostChange {
    #[must_use]
    pub fn lean_site(&self) -> String {
        let mut out = String::from("⟨");
        for (i, (host, config)) in self.hosts.iter().zip(&self.configs).enumerate() {
            if i == 1 {
                out.push_str(", ");
            }
            out.push('⟨');
            symbol(&host.tag.value, &mut out);
            out.push_str(", ");
            config.write(&mut out);
            out.push('⟩');
        }
        out.push('⟩');
        out
    }
}
