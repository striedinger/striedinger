use super::{Json, initialize, symbol};
use std::fmt::Write;

pub(super) fn declaration<'a>(f: &'a Json, keys: &mut Vec<&'a str>) -> String {
    let name = symbol(&f["name"], keys);
    let code = symbol(&f["code_sha256"], keys);
    let arity = f["arity"].as_u64().expect("function arity");
    let asynchronous = f["asynchronous"].as_bool().expect("function kind");
    let captures = f["captures"]
        .as_array()
        .expect("function captures")
        .iter()
        .map(|c| {
            let name = symbol(&c["name"], keys);
            let t = &c["target"];
            let target = if let Some(slot) = t.get("local") {
                format!(".cell {}", slot[0].as_u64().expect("local capture"))
            } else if let Some(origin) = t.get("module") {
                let code = symbol(&origin["declaration_sha256"], keys);
                let offset = origin["offset"].as_u64().expect("module binding offset");
                format!(".moduleCell {code} {offset}")
            } else if let Some(binding) = t.get("imported") {
                let (source, import) = initialize::import(binding, keys);
                format!(".imported {source} {import}")
            } else {
                assert_eq!(t, "global");
                ".globalName".into()
            };
            format!("({name},{target})")
        })
        .collect::<Vec<_>>()
        .join(",");
    format!("⟨{name},{code},{arity},{asynchronous},[{captures}]⟩")
}

#[derive(Default)]
pub(super) struct Layouts<'a> {
    seen: Vec<(&'a Json, Vec<&'a str>)>,
}

impl<'a> Layouts<'a> {
    pub(super) fn claim(
        &mut self,
        layouts: &'a Json,
        keys: &mut Vec<&'a str>,
        script: &mut String,
    ) -> String {
        let index = if let Some(i) = self
            .seen
            .iter()
            .position(|(prev, prefix)| *prev == layouts && prefix.starts_with(keys))
        {
            keys.clone_from(&self.seen[i].1);
            i
        } else {
            let i = self.seen.len();
            render(i, layouts, keys, script);
            self.seen.push((layouts, keys.clone()));
            i
        };
        format!("Captures.Agree layoutA{index} layoutB{index}")
    }
}

fn render<'a>(i: usize, layouts: &'a Json, keys: &mut Vec<&'a str>, script: &mut String) {
    for (j, side) in ["A", "B"].iter().enumerate() {
        if j == 1 && layouts[0] == layouts[1] {
            writeln!(script, "private def layoutB{i} := layoutA{i}")
                .expect("shared capture layout");
            continue;
        }
        let plan = &layouts[j];
        let caller = symbol(&plan["export"], keys);
        let origins = plan["locals"]
            .as_array()
            .expect("local origins")
            .iter()
            .map(|v| {
                let slot = v["slot"][0].as_u64().expect("captured binding");
                let kind = symbol(&v["kind"], keys);
                let index = v["index"].as_u64().expect("declaration position");
                let offset = v["offset"].as_u64().expect("binding offset");
                let code = symbol(&v["declaration_sha256"], keys);
                format!("({slot},{kind},{index},{offset},{code})")
            })
            .collect::<Vec<_>>()
            .join(",");
        let functions = plan["functions"]
            .as_array()
            .expect("declarations")
            .iter()
            .map(|f| declaration(f, keys))
            .collect::<Vec<_>>()
            .join(",");
        writeln!(
            script,
            "private def layout{side}{i} : Captures.Layout := ⟨{caller},[{origins}],[{functions}]⟩"
        )
        .expect("capture layout");
    }
}
