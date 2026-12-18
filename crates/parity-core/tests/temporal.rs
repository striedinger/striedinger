use parity_core::{Function, Language, Value, contracts::explore, lower};

fn function(source: &str) -> Function {
    lower(source, Language::JavaScript, false).unwrap()
}

fn table(mut code: usize) -> [[usize; 2]; 3] {
    std::array::from_fn(|_| {
        std::array::from_fn(|_| {
            let v = code % 3;
            code /= 3;
            v
        })
    })
}

fn avoids(edges: &[[usize; 2]; 3], goal: usize) -> bool {
    (0..8).any(|events| {
        let mut state = 0;
        for i in 0..3 {
            if (goal >> state) & 1 != 0 {
                return false;
            }
            state = edges[state][(events >> i) & 1];
        }
        (goal >> state) & 1 == 0
    })
}

#[test]
fn all_three_state_boolean_transition_tables_agree_with_path_enumeration() {
    let initial = function("const start=()=>0;");
    let goals: Vec<_> = (0..8)
        .map(|mask| {
            function(&format!(
                "const goal=s=>s===0?{}:s===1?{}:{};",
                mask & 1 != 0,
                mask & 2 != 0,
                mask & 4 != 0
            ))
        })
        .collect();
    for code in 0..729 {
        let edges = table(code);
        let [zero, one, two] = edges.map(|[off, on]| format!("(x?{on}:{off})"));
        let step = function(&format!(
            "const step=(s,x)=>s===0?{zero}:s===1?{one}:{two};"
        ));
        for (mask, goal) in goals.iter().enumerate() {
            let graph = explore(&step, &initial, None, Some(goal)).unwrap();
            assert!(graph.closed);
            assert_eq!(
                graph.violation.is_some(),
                avoids(&edges, mask),
                "{code}, {mask}"
            );
            if let Some(trace) = graph.violation {
                let start = trace.repeat_from.unwrap();
                assert!(start < trace.events.len());
                assert_eq!(trace.states[0], 0);
                assert_eq!(trace.states.last(), Some(&trace.states[start]));
                let mut state = 0;
                for (&event, &next) in trace.events.iter().zip(&trace.states[1..]) {
                    state = edges[state][event];
                    assert_eq!(
                        graph.states[next],
                        Value::Number([0.0_f64, 1.0, 2.0][state].to_bits())
                    );
                    assert_eq!(mask & (1 << state), 0);
                }
            }
        }
    }
}
