use super::{Atom, Component, JsxComparison, Scalar, Tree};
use std::fmt::Write;

fn encode(expr: &Scalar, guard: &str, visits: &mut Vec<String>) -> Result<String, String> {
    Ok(match expr {
        Scalar::Prop(name) if *name == visits.len().to_string() => {
            visits.push(guard.to_owned());
            format!("(= p{name} 1)")
        }
        Scalar::Boolean(b) => b.to_string(),
        Scalar::Not(child) => format!("(not {})", encode(child, guard, visits)?),
        Scalar::And(a, b) | Scalar::Or(a, b) => {
            let left = encode(a, guard, visits)?;
            let (op, active) = if matches!(expr, Scalar::And(..)) {
                ("and", format!("(and {guard} {left})"))
            } else {
                ("or", format!("(and {guard} (not {left}))"))
            };
            let right = encode(b, &active, visits)?;
            format!("({op} {left} {right})")
        }
        Scalar::Choice(c, a, b) => {
            let test = encode(c, guard, visits)?;
            let yes = encode(a, &format!("(and {guard} {test})"), visits)?;
            let no = encode(b, &format!("(and {guard} (not {test}))"), visits)?;
            format!("(ite {test} {yes} {no})")
        }
        _ => return Err("invalid path decision".into()),
    })
}

fn observations(component: &Component, count: usize) -> Result<Vec<String>, String> {
    let Tree::Leaf(value) = &component.tree else {
        return Err("expected a path decision".into());
    };
    let mut visits = Vec::new();
    let decision = encode(value, "true", &mut visits)?;
    if visits.len() != count {
        return Err("unpaired path operands".into());
    }
    visits.push(decision);
    Ok(visits)
}

impl JsxComparison {
    pub(in super::super) fn paths(
        declarations: [Component; 2],
        path_atoms: Vec<Atom>,
    ) -> Result<Self, String> {
        let n = path_atoms.len();
        let a = observations(&declarations[0], n)?;
        let b = observations(&declarations[1], n)?;
        let mut query = String::from(
            "(set-option :timeout 5000)\n(set-option :rlimit 10000000)\n(set-option :memory_max_size 512)\n",
        );
        for i in 0..n {
            writeln!(
                query,
                "(declare-const p{i} Int)\n(assert (or (= p{i} 0) (= p{i} 1)))"
            )
            .unwrap();
        }
        query.push_str("(assert (or");
        for (x, y) in a.into_iter().zip(b) {
            write!(query, " (distinct {x} {y})").unwrap();
        }
        query.push_str("))\n");
        super::finish(&mut query, n);
        Ok(Self {
            declarations,
            promise_plans: None,
            async_exits: None,
            numeric_order: None,
            path_atoms,
            reachable_pairs: 1,
            traces: vec![vec![]],
            props: (0..n).map(|i| i.to_string()).collect(),
            atoms: vec![],
            query,
            extra: 0,
        })
    }
}
