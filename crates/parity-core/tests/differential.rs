use parity_core::{Intrinsics, Language, Value, evaluate, lower_module};
use std::fmt::Write as FmtWrite;
use std::{
    io::Write,
    process::{Command, Stdio},
};

fn literal(value: Value) -> String {
    match value {
        Value::Number(bits) => format!("number('{bits:016x}')"),
        Value::Boolean(b) => b.to_string(),
        Value::String(label) => serde_json::to_string(&label).unwrap(),
        Value::Null => "null".into(),
        Value::Undefined => "undefined".into(),
    }
}
fn inputs() -> Vec<Value> {
    let mut values = vec![
        Value::Number(0),
        Value::Number((-0.0_f64).to_bits()),
        Value::Number(f64::NAN.to_bits()),
        Value::Number(f64::INFINITY.to_bits()),
        Value::Number(f64::NEG_INFINITY.to_bits()),
        Value::Number(0.5_f64.to_bits()),
        Value::Number((-0.5_f64).to_bits()),
        Value::Number(0.5_f64.next_down().to_bits()),
        Value::Number((-0.5_f64).next_down().to_bits()),
        Value::Number((-1.5_f64).to_bits()),
        Value::Number(4_503_599_627_370_495.5_f64.to_bits()),
        Value::Number(9_007_199_254_740_991.0_f64.to_bits()),
        Value::Number((-9_007_199_254_740_992.0_f64).to_bits()),
        Value::Boolean(false),
        Value::Boolean(true),
        Value::Null,
        Value::Undefined,
    ];
    let mut state = 0xa6e8_9d27_3f04_b152_u64;
    for _ in 0..96 {
        state ^= state << 13;
        state ^= state >> 7;
        state ^= state << 17;
        values.push(Value::Number(state));
    }
    values
}

#[test]
fn generated_programs_match_javascript_engine() {
    let values = inputs();
    let mut program = String::from(
        "function number(h){const d=new DataView(new ArrayBuffer(8));d.setBigUint64(0,BigInt('0x'+h));return d.getFloat64(0);} let failures=0;\n",
    );
    let bodies = [
        "x+y",
        "x-y",
        "x*y",
        "x/y",
        "x&y",
        "x|y",
        "x^y",
        "~x",
        "-x",
        "+x",
        "!x",
        "x&&y",
        "x||y",
        "x??y",
        "x>y",
        "x<=y",
        "x===y",
        "x!==y",
        "Math.max(x,y)",
        "x?y:x",
        "Math.abs(x)",
        "Math.floor(x)",
        "Math.round(x)",
        "Math.round((x * 9) / 16)",
        "Number.isFinite(x)",
        "Number.isSafeInteger(x)",
        "typeof x === 'number'",
        "x ? 'yes' : 'no'",
        "Number.NaN",
    ];
    for body in bodies {
        let function = lower_module(
            &format!("const f=(x,y)=>{body};"),
            Language::TypeScript,
            None,
            Intrinsics::Numeric,
        )
        .unwrap()
        .function;
        for (i, left) in values.iter().enumerate() {
            for right in [
                values[(i * 17 + 3) % values.len()],
                Value::Number(1.0_f64.to_bits()),
                Value::Number((-0.0_f64).to_bits()),
            ] {
                let result = evaluate(&function, &[*left, right]).unwrap();
                let expected = literal(result);
                let _ = writeln!(
                    program,
                    "{{const x={},y={};if(!Object.is(({body}),{expected})) failures++;}}",
                    literal(*left),
                    literal(right)
                );
            }
        }
    }
    program.push_str("process.stdout.write(String(failures));");
    let mut child = Command::new("timeout")
        .args(["10", "node", "--max-old-space-size=128", "-"])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .unwrap();
    child
        .stdin
        .take()
        .unwrap()
        .write_all(program.as_bytes())
        .unwrap();
    let output = child.wait_with_output().unwrap();
    assert!(
        output.status.success(),
        "{}",
        String::from_utf8_lossy(&output.stderr)
    );
    assert_eq!(output.stdout, b"0");
}
