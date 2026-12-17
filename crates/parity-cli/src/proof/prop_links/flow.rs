use super::{Json, actions, initialize};
use std::fmt::Write;

pub(super) fn claim<'a>(
    i: usize,
    item: &'a Json,
    keys: &mut Vec<&'a str>,
    script: &mut String,
) -> (String, String) {
    for (side, label, config) in [(0, "A", "input"), (1, "B", "output")] {
        if side == 1
            && ["flow", "entry", "arguments"]
                .iter()
                .all(|key| item[*key][0] == item[*key][1])
        {
            writeln!(script, "private def flowB{i} := flowA{i}").expect("shared flow");
            continue;
        }
        let plan = &item["flow"][side];
        let mut slots = Vec::new();
        let parameters = plan["parameters"]
            .as_array()
            .expect("flow parameters")
            .iter()
            .map(|p| initialize::pattern(p, keys, &mut slots))
            .collect::<Vec<_>>()
            .join(", ");
        let imports = plan["imports"]
            .as_array()
            .expect("flow imports")
            .iter()
            .map(|p| {
                (
                    p["slot"][0].as_u64().expect("import slot"),
                    initialize::import(&p["binding"], keys),
                )
            })
            .collect::<Vec<_>>();
        let path = if item["evaluation"] == "from_bindings" {
            let name = ["left", "right"][side];
            format!("{name}{i}")
        } else {
            actions(&item["entry"][side], keys)
        };
        writeln!(script,"private def flow{label}{i} : Flow.Plan := ⟨[{parameters}], {slots:?}, {imports:?}, {path}, {config}{i}⟩").expect("flow plan");
    }
    (
        format!("Flow.Agree flowA{i} flowB{i} fields{i} rest{i}"),
        "Flow.prove _ _ _ _ rfl rfl".into(),
    )
}
