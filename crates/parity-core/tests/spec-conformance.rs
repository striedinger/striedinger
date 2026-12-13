use parity_core::{
    Domain, ECMA262_REVISION, Expr, Language, Value, evaluate, lower, number_model, obligation,
};
use serde::Deserialize;
use std::{
    fmt::Write as FmtWrite,
    io::Write,
    process::{Command, Stdio},
};

#[derive(Deserialize)]
struct Corpus {
    format: String,
    specification_revision: String,
    test262_revision: String,
    test262_license: String,
    cases: Vec<Case>,
}
#[derive(Deserialize)]
struct Case {
    id: String,
    expression: String,
    expected: Value,
    clauses: Vec<String>,
    test262_path: Option<String>,
}
fn corpus() -> Corpus {
    serde_json::from_str(include_str!("../conformance/primitive-cases.json")).unwrap()
}

fn literal(value: Value) -> String {
    match value {
        Value::Number(bits) => format!("number('{bits:016x}')"),
        Value::Boolean(value) => value.to_string(),
        Value::Undefined => "undefined".into(),
        Value::String(label) => serde_json::to_string(&label).unwrap(),
        Value::Null => "null".into(),
    }
}
fn engine(tool: &str, script: &str) -> String {
    let mut command = Command::new("timeout");
    command.args(["15", tool]);
    if tool == "node" {
        command.args(["--max-old-space-size=128", "-"]);
    } else {
        command.args(["run", "-"]);
    }
    let mut child = command
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .unwrap();
    let delivery = child.stdin.take().unwrap().write_all(script.as_bytes());
    let output = child.wait_with_output().unwrap();
    assert!(
        output.status.success(),
        "{tool}: {} {}",
        String::from_utf8_lossy(&output.stdout),
        String::from_utf8_lossy(&output.stderr)
    );
    delivery.unwrap();
    String::from_utf8(output.stdout).unwrap()
}
const NUMBER: &str = "function number(h){const d=new DataView(new ArrayBuffer(8));d.setBigUint64(0,BigInt('0x'+h));return d.getFloat64(0);}";

#[test]
fn spec_derived_golden_cases_match_rust_node_and_bun() {
    let corpus = corpus();
    assert_eq!(corpus.format, "parity.spec-corpus.v1");
    assert_eq!(corpus.specification_revision, ECMA262_REVISION);
    assert!(number_model().contains(ECMA262_REVISION));
    assert_eq!(corpus.test262_revision.len(), 40);
    assert_eq!(corpus.test262_license, "LICENSE-test262.txt");
    let index: serde_json::Value =
        serde_json::from_str(include_str!("../conformance/specification-index.json")).unwrap();
    assert_eq!(index["revision"], ECMA262_REVISION);
    let mut script = NUMBER.to_owned();
    for case in &corpus.cases {
        assert_ne!(case.clauses.as_slice(), &[] as &[String]);
        for clause in &case.clauses {
            assert!(
                index["clauses"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .any(|entry| entry["id"] == *clause && entry["line"].is_u64()),
                "untraced clause {clause}"
            );
        }
        if let Some(path) = &case.test262_path {
            assert!(path.starts_with("test/"));
        }
        let function = lower(
            &format!("const f=()=>{};", case.expression),
            Language::TypeScript,
            true,
        )
        .unwrap();
        let actual = evaluate(&function, &[]).unwrap();
        assert!(
            actual.same_value(case.expected),
            "{}: {:?} != {:?}",
            case.id,
            actual,
            case.expected
        );
        let _ = writeln!(
            script,
            "if(!Object.is(({}),{}))throw Error({});",
            case.expression,
            literal(case.expected),
            serde_json::to_string(&case.id).unwrap()
        );
    }
    script.push_str("process.stdout.write('ok');");
    for tool in ["node", "bun"] {
        assert_eq!(engine(tool, &script), "ok");
    }
}

#[test]
fn all_exponents_signs_and_mantissa_edges_match_exact_spec_and_two_engines() {
    let mut patterns = Vec::new();
    for sign in [0_u64, 1_u64 << 63] {
        for exponent in 0_u64..2048 {
            for fraction in [
                0,
                1,
                0x0007_ffff_ffff_ffff,
                0x0008_0000_0000_0000,
                0x000f_ffff_ffff_fffe,
                0x000f_ffff_ffff_ffff,
            ] {
                patterns.push(sign | (exponent << 52) | fraction);
            }
        }
    }
    let mut random = 0xe327_ab81_d04c_69f2_u64;
    for _ in 0..4096 {
        random ^= random << 13;
        random ^= random >> 7;
        random ^= random << 17;
        patterns.push(random);
    }
    let hex: Vec<_> = patterns.iter().map(|bits| format!("{bits:016x}")).collect();
    let encoded = serde_json::to_string(&hex).unwrap();
    let script = format!(
        r"{NUMBER}
function specification(h) {{
    const bits=BigInt('0x'+h), negative=(bits>>63n)!==0n;
    const field=Number((bits>>52n)&2047n), fraction=bits&4503599627370495n;
    if(field===2047)return 0;
    const coefficient=field===0?fraction:4503599627370496n+fraction;
    const exponent=field===0?-1074:field-1075;
    const truncated=exponent<0?coefficient/(1n<<BigInt(-exponent)):coefficient*(1n<<BigInt(exponent));
    const integer=negative?-truncated:truncated;
    const modulo=((integer%4294967296n)+4294967296n)%4294967296n;
    return Number(modulo>=2147483648n?modulo-4294967296n:modulo);
}}
const results={encoded}.map(h=>{{const expected=specification(h),actual=number(h)|0;if(!Object.is(expected,actual))throw Error(h);return actual;}});
process.stdout.write(JSON.stringify(results));"
    );
    let function = lower("const f=(x:number)=>x|0;", Language::TypeScript, false).unwrap();
    for tool in ["node", "bun"] {
        let results: Vec<i32> = serde_json::from_str(&engine(tool, &script)).unwrap();
        assert_eq!(results.len(), patterns.len());
        for (bits, expected) in patterns.iter().zip(results) {
            assert_eq!(
                evaluate(&function, &[Value::Number(*bits)]).unwrap(),
                Value::Number(f64::from(expected).to_bits()),
                "{tool} raw bits {bits:016x}"
            );
        }
    }
}

fn has_abstract_coercion(expression: &Expr) -> bool {
    match expression {
        Expr::Unary(operator, operand) => {
            operator.as_str() == "~" || has_abstract_coercion(operand)
        }
        Expr::Binary(operator, left, right) => {
            ["&", "|", "^"].contains(&operator.as_str())
                || has_abstract_coercion(left)
                || has_abstract_coercion(right)
        }
        Expr::Select(test, left, right) => {
            has_abstract_coercion(test)
                || has_abstract_coercion(left)
                || has_abstract_coercion(right)
        }
        Expr::Input(_) | Expr::Literal(_) => false,
    }
}
fn constant(value: Value) -> String {
    match value {
        Value::Number(bits) => {
            let number = f64::from_bits(bits);
            if number.is_nan() {
                "NaN".into()
            } else if number == f64::INFINITY {
                "Infinity".into()
            } else if number == f64::NEG_INFINITY {
                "-Infinity".into()
            } else if bits == (-0.0_f64).to_bits() {
                "-0".into()
            } else {
                number.to_string()
            }
        }
        Value::Boolean(value) => value.to_string(),
        Value::Undefined => "undefined".into(),
        Value::String(label) => serde_json::to_string(&label).unwrap(),
        Value::Null => "null".into(),
    }
}
fn solver(query: &str) -> String {
    let mut child = Command::new("timeout")
        .args(["3", "z3", "-in", "-smt2"])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .unwrap();
    child
        .stdin
        .take()
        .unwrap()
        .write_all(query.as_bytes())
        .unwrap();
    let output = child.wait_with_output().unwrap();
    assert!(
        output.status.success(),
        "{}",
        String::from_utf8_lossy(&output.stderr)
    );
    String::from_utf8(output.stdout).unwrap()
}
#[test]
fn nonabstract_golden_cases_independently_validate_smt_equality_and_disequality() {
    let mut checked = 0;
    for case in corpus().cases {
        let original = lower(
            &format!("const f=()=>{};", case.expression),
            Language::TypeScript,
            true,
        )
        .unwrap();
        if has_abstract_coercion(original.result()) {
            continue;
        }
        let expected = lower(
            &format!("const f=()=>{};", constant(case.expected)),
            Language::TypeScript,
            false,
        )
        .unwrap();
        let query = obligation(&original, &expected, &[], 1000).unwrap();
        assert!(
            solver(&query).starts_with("unsat"),
            "{}: expected equality",
            case.id
        );
        let wrong = match case.expected {
            Value::Boolean(value) => Value::Boolean(!value),
            Value::Number(0) => Value::Number((-0.0_f64).to_bits()),
            _ => Value::Number(0),
        };
        let candidate = lower(
            &format!("const f=()=>{};", constant(wrong)),
            Language::TypeScript,
            false,
        )
        .unwrap();
        let query = obligation(&original, &candidate, &[], 1000).unwrap();
        assert!(
            solver(&query).starts_with("sat"),
            "{}: expected difference",
            case.id
        );
        checked += 1;
    }
    assert_eq!(checked, 52);
}
#[test]
fn checked_rules_agree_in_two_engines_at_boolean_and_numeric_boundaries() {
    let script = r#"
let checked = 0;
function same(left, right) {
  if (!Object.is(left, right)) throw Error("different returns");
  checked++;
}
for (let mask = 0; mask < 16; mask++) {
  const [a,b,c,d] = [1,2,4,8].map(bit => !!(bit & mask));
  same(a && b || c ? d : !d, (c || b && a) ? d : !d);
  same(a ? b : c ? d : false, a && b || !a && c && d);
  same(!(a || b), !a && !b);
  same(true, a || !a);
}
const edges = [0,-0,NaN,Infinity,-Infinity,1.5,-1.5,2**31,2**32+1,Number.MAX_VALUE,true,false,null,undefined];
for (const x of edges) for (const y of edges) for (const z of edges) {
  same(~(x & y), ~x | ~y);
  same(~(x | y), ~x & ~y);
  same(~(x ^ y), ~x ^ y);
  same((x & y) | (x & z), x & (y | z));
  same((x & y) | (x ^ y), x | y);
  same(x ? y : z, !x ? z : y);
  same(x ? y & z : ~(y ^ z), !x ? ~(y ^ z) : y & z);
  for (const flag of [true,false]) {
    same(flag ? x : y, !flag ? y : x);
    same(flag ? x & y : ~(x ^ z), !flag ? ~(x ^ z) : x & y);
  }
}
console.log(checked);
"#;
    for tool in ["node", "bun"] {
        assert_eq!(
            engine(tool, script).trim(),
            (64 + 11 * 14_usize.pow(3)).to_string()
        );
    }
}

#[test]
fn modeled_smt_inputs_independently_reach_every_tag_and_number_boundary() {
    let identity = lower("const f=(x,y)=>x;", Language::JavaScript, false).unwrap();
    let query = obligation(&identity, &identity, &[Domain::Modeled; 2], 1000).unwrap();
    let (declarations, _) = query.split_once("(assert").unwrap();
    let mut script = declarations.to_owned();
    let values = [
        "L",
        "U",
        "(B true)",
        "(B false)",
        "(N zero)",
        "(N (_ -zero 11 53))",
        "(N nan)",
        "(N (_ +oo 11 53))",
        "(N (_ -oo 11 53))",
        "(N ((_ to_fp 11 53) #x0000000000000001))",
    ];
    for x in values {
        for y in values {
            writeln!(
                script,
                "(push 1) (assert (= p0 {x})) (assert (= p1 {y})) (check-sat) (pop 1)"
            )
            .unwrap();
        }
    }
    let result = solver(&script);
    assert_eq!(
        result.lines().collect::<Vec<_>>(),
        vec!["sat"; values.len().pow(2)]
    );
}

#[test]
fn application_operations_agree_with_both_engines_and_z3() {
    use parity_core::{Intrinsics, lower_module};

    let mut script = String::from(NUMBER);
    for (expression, expected) in [
        ("Math.floor(-0)", "-0"),
        ("Math.floor(-5e-324)", "-1"),
        ("Math.floor(-1.5)", "-2"),
        ("Math.floor(0.9999999999999999)", "0"),
        ("Math.floor(undefined)", "NaN"),
        ("Math.floor(-Infinity)", "-Infinity"),
        ("Math.floor(null)", "0"),
        ("Math.round(-0)", "-0"),
        ("Math.round(-5e-324)", "-0"),
        ("Math.round(-0.5)", "-0"),
        ("Math.round(-0.5000000000000001)", "-1"),
        ("Math.round(-1.5)", "-1"),
        ("Math.round(-1.5000000000000002)", "-2"),
        ("Math.round(0.49999999999999994)", "0"),
        ("Math.round(0.5)", "1"),
        ("Math.round(4503599627370495.5)", "4503599627370496"),
        ("Math.round(-4503599627370495.5)", "-4503599627370495"),
        ("Math.round(4503599627370497)", "4503599627370497"),
        (
            "Math.round(1.7976931348623157e308)",
            "1.7976931348623157e308",
        ),
        ("Math.round(Infinity)", "Infinity"),
        ("Math.round(-Infinity)", "-Infinity"),
        ("Math.round(NaN)", "NaN"),
        ("Math.round(true)", "1"),
        ("Math.round(null)", "0"),
        ("Math.round(undefined)", "NaN"),
        ("Math.abs(-0)", "0"),
        ("Math.abs(null)", "0"),
        ("Math.abs(undefined)", "NaN"),
        ("Math.abs(-Infinity)", "Infinity"),
        ("Number.NaN", "NaN"),
        ("Number.isFinite(false)", "false"),
        ("Number.isFinite(null)", "false"),
        ("Number.isFinite(undefined)", "false"),
        ("Number.isFinite(NaN)", "false"),
        ("Number.isFinite(Infinity)", "false"),
        ("Number.isFinite(-0)", "true"),
        ("Number.isSafeInteger(false)", "false"),
        ("Number.isSafeInteger(null)", "false"),
        ("Number.isSafeInteger(-0)", "true"),
        ("Number.isSafeInteger(0.5)", "false"),
        ("Number.isSafeInteger(NaN)", "false"),
        ("Number.isSafeInteger(-Infinity)", "false"),
        ("Number.isSafeInteger(9007199254740991)", "true"),
        ("Number.isSafeInteger(-9007199254740991)", "true"),
        ("Number.isSafeInteger(9007199254740992)", "false"),
        ("Number.isSafeInteger(-9007199254740992)", "false"),
        ("typeof NaN === 'number'", "true"),
        ("typeof null === 'number'", "false"),
        ("typeof true === 'number'", "false"),
        ("typeof undefined === 'number'", "false"),
        ("null ? 'no' : 'yes'", "'yes'"),
        ("false ? null : ''", "''"),
    ] {
        let parse = |text: &str| {
            lower_module(
                &format!("const f=()=>{text};"),
                Language::JavaScript,
                None,
                Intrinsics::Numeric,
            )
            .unwrap()
            .function
        };
        let actual = parse(expression);
        let expected = parse(expected);
        let value = evaluate(&expected, &[]).unwrap();
        assert!(
            evaluate(&actual, &[]).unwrap().same_value(value),
            "{expression}"
        );
        let query = obligation(&actual, &expected, &[], 1000).unwrap();
        assert!(solver(&query).starts_with("unsat"), "{expression}");
        writeln!(
            script,
            "if(!Object.is(({expression}),{}))throw Error('mismatch');",
            literal(value)
        )
        .unwrap();
    }
    script.push_str("process.stdout.write('ok');");
    for tool in ["node", "bun"] {
        assert_eq!(engine(tool, &script), "ok");
    }
}

#[test]
fn nested_optional_selections_match_real_property_reads_on_both_engines() {
    use parity_core::{Intrinsics, lower_records};
    let original = "function f(r){return r.settings?.video?.speed??r.fallback;}";
    let replacement = "function choose(x,y){if(x===undefined||x===null)return y;return x;}function g(s){return choose(s.settings?.video?.speed,s.fallback);}";
    let candidate = replacement.replace("function g(", "function f(");
    let ([left, right], layout) = lower_records(
        [original, &candidate],
        [Language::JavaScript; 2],
        Some("f"),
        Intrinsics::None,
    )
    .unwrap();
    let names: Vec<_> = layout
        .slots()
        .iter()
        .map(|s| s.path.fields.join("."))
        .collect();
    assert_eq!(
        names,
        [
            "fallback",
            "settings",
            "settings.video",
            "settings.video.speed"
        ]
    );
    let mut script = format!(
        "{NUMBER}{original}{replacement} function freeze(fields){{return Object.freeze(Object.assign(Object.create(null),fields));}}"
    );
    let values = [
        Value::Number(0),
        Value::Number(1 << 63),
        Value::Number(f64::NAN.to_bits()),
        Value::Number(f64::INFINITY.to_bits()),
        Value::Boolean(false),
        Value::Boolean(true),
        Value::Null,
        Value::Undefined,
    ];
    for fallback in values {
        for speed in values {
            for settings in [false, true] {
                for video in [false, true] {
                    let inputs = [
                        fallback,
                        Value::Boolean(settings),
                        Value::Boolean(video),
                        speed,
                    ];
                    let expected = evaluate(&left.function, &inputs).unwrap();
                    assert!(expected.same_value(evaluate(&right.function, &inputs).unwrap()));
                    let fields = if !settings {
                        String::new()
                    } else if !video {
                        "settings:freeze({}),".into()
                    } else {
                        format!(
                            "settings:freeze({{video:freeze({{speed:{}}})}}),",
                            literal(speed)
                        )
                    };
                    writeln!(script,"{{const r=freeze({{{fields}fallback:{}}}),e={};if(!Object.is(f(r),e)||!Object.is(g(r),e))throw Error('record mismatch');}}",literal(fallback),literal(expected)).unwrap();
                }
            }
        }
    }
    script.push_str("process.stdout.write('ok');");
    for tool in ["node", "bun"] {
        assert_eq!(engine(tool, &script), "ok");
    }
}

#[test]
fn initialized_primitive_exports_match_the_specification_corpus() {
    use parity_core::{Application, Comparison, Intrinsics, ModuleSource, Shape};
    for case in corpus().cases {
        let code = format!(
            "const initial={};export const observed=initial;",
            case.expression
        );
        let snapshot = |language| {
            Application::new(
                [(
                    String::from("init.js"),
                    ModuleSource {
                        text: &code,
                        language,
                    },
                )]
                .into(),
                Intrinsics::Numeric,
            )
        };
        let mut js = snapshot(Language::JavaScript);
        let mut ts = snapshot(Language::TypeScript);
        let result = js.compare(&mut ts, "init.js", false);
        if case.expression.starts_with("Math.max(") {
            assert!(result.is_err(), "{}", case.id);
            continue;
        }
        let Comparison::Exports(mut entries) = result.unwrap() else {
            panic!()
        };
        let entry = entries.remove("observed").unwrap().unwrap();
        assert_eq!(entry.shape, Shape::Constant);
        for side in &entry.components[0] {
            assert!(
                evaluate(&side.function, &[])
                    .unwrap()
                    .same_value(case.expected),
                "{}",
                case.id
            );
        }
    }
}

#[test]
fn rounding_requires_pristine_intrinsics_and_a_single_primitive_argument() {
    use parity_core::{Intrinsics, lower_module};
    let lower =
        |source: &str, intrinsics| lower_module(source, Language::JavaScript, None, intrinsics);
    for method in ["floor", "round"] {
        let source = format!("const f=x=>Math.{method}(x);");
        for intrinsics in [Intrinsics::None, Intrinsics::MathMax] {
            assert!(lower(&source, intrinsics).is_err());
        }
        for call in [
            format!("const f=Math=>Math.{method}(0);"),
            format!("const f=x=>Math.{method}(x,0);"),
            format!("const f=x=>Math.{method}(...x);"),
            format!("const f=x=>Math.{method}('1');"),
            format!("const f=x=>Math?.{method}(x);"),
            format!("const f=x=>Math.{method}();"),
        ] {
            assert!(lower(&call, Intrinsics::Numeric).is_err(), "{call}");
        }
    }
}

#[test]
fn every_half_integer_exponent_and_its_neighbors_match_rust_node_bun_and_smt() {
    use parity_core::{Intrinsics, lower_module};
    let mut script = String::from(NUMBER);
    let mut queries = Vec::new();
    for exponent in -1..=51 {
        let tie = if exponent == -1 {
            0.5
        } else {
            2.0_f64.powi(exponent) + 0.5
        };
        for x in [tie, -tie] {
            for value in [x.next_down(), x, x.next_up()] {
                let expression = format!("Math.round({value})");
                let actual = lower_module(
                    &format!("const f=()=>{expression};"),
                    Language::JavaScript,
                    None,
                    Intrinsics::Numeric,
                )
                .unwrap()
                .function;
                let expected = evaluate(&actual, &[]).unwrap();
                writeln!(
                    script,
                    "if(!Object.is({expression},{}))throw Error('{expression}');",
                    literal(expected)
                )
                .unwrap();
                let result = lower(
                    &format!("const f=()=>{};", constant(expected)),
                    Language::JavaScript,
                    false,
                )
                .unwrap();
                queries.push(obligation(&actual, &result, &[], 1000).unwrap());
            }
        }
    }
    script.push_str("process.stdout.write('ok');");
    for tool in ["node", "bun"] {
        assert_eq!(engine(tool, &script), "ok");
    }
    for chunk in queries.chunks(24) {
        let answer = solver(&chunk.join("(reset)\n"));
        assert_eq!(
            answer.lines().filter(|s| *s == "unsat").count(),
            chunk.len(),
            "{answer}"
        );
    }
}

#[test]
fn only_the_operands_of_one_numeric_product_commute() {
    use parity_core::{Intrinsics, lower_module};
    let parse = |expr: &str| {
        lower_module(
            &format!("const f=(x,y,z)=>Math.round({expr});"),
            Language::JavaScript,
            None,
            Intrinsics::Numeric,
        )
        .unwrap()
        .function
    };
    let original = parse("(x * y) / z");
    let swapped = parse("(y * x) / z");
    assert_ne!(original, swapped);
    let query = obligation(&original, &swapped, &[Domain::Modeled; 3], 1000).unwrap();
    assert_eq!(query.matches("(fp.mul ").count(), 1);
    assert_eq!(query.matches("(fp.div ").count(), 1);
    let values = [
        0.,
        -0.,
        f64::NAN,
        f64::INFINITY,
        f64::NEG_INFINITY,
        1.,
        -1.,
        f64::MAX,
        f64::from_bits(1),
    ]
    .map(|x| Value::Number(x.to_bits()))
    .into_iter()
    .chain([
        Value::Boolean(true),
        Value::Boolean(false),
        Value::Undefined,
        Value::Null,
    ])
    .collect::<Vec<_>>();
    for x in &values {
        for y in &values {
            let inputs = [*x, *y, Value::Number(1f64.to_bits())];
            assert!(
                evaluate(&original, &inputs)
                    .unwrap()
                    .same_value(evaluate(&swapped, &inputs).unwrap())
            );
        }
    }
    let inputs = [3.3f64, 5., 3.].map(|x| Value::Number(x.to_bits()));
    assert_eq!(
        evaluate(&original, &inputs).unwrap(),
        Value::Number(6f64.to_bits())
    );
    assert_eq!(
        evaluate(&parse("(x / z) * y"), &inputs).unwrap(),
        Value::Number(5f64.to_bits())
    );
}

#[test]
fn stable_math_is_extensional_and_preserves_ordered_arguments() {
    use parity_core::{Intrinsics, lower_module};
    let parse = |expr: &str| {
        lower_module(
            &format!("const f=()=>{expr};"),
            Language::JavaScript,
            None,
            Intrinsics::StableMath,
        )
        .unwrap()
        .function
    };
    for (expr, expected) in [
        ("Object.is(0,-0)", false),
        ("Object.is(0/0,NaN)", true),
        ("Object.is(null,undefined)", false),
        ("Object.is(1,true)", false),
        ("Object.is(undefined,undefined)", true),
        ("Object.is(false,false)", true),
        ("false && Math.hypot(3,4)", false),
        ("true || 10 ** 2", true),
    ] {
        let actual = parse(expr);
        assert_eq!(evaluate(&actual, &[]).unwrap(), Value::Boolean(expected));
        assert!(
            solver(
                &obligation(
                    &actual,
                    &parse(if expected { "true" } else { "false" }),
                    &[],
                    1000
                )
                .unwrap()
            )
            .starts_with("unsat")
        );
    }
    for (a, b, same) in [
        ("10 ** true", "10 ** 1", true),
        ("10 ** 2", "100", false),
        ("10 ** 2", "10 ** 4", false),
        ("Math.hypot(3,4)", "Math.hypot(4,3)", false),
        ("Math.hypot(0,1)", "Math.hypot(-0,1)", false),
        ("Math.hypot(null,+true)", "Math.hypot(0,1)", true),
        ("Math.hypot(10,2)", "10 ** 2", false),
    ] {
        let actual = parse(a);
        assert!(evaluate(&actual, &[]).is_err());
        let answer = solver(&obligation(&actual, &parse(b), &[], 1000).unwrap());
        assert!(
            answer.starts_with(if same { "unsat" } else { "sat" }),
            "{a} and {b}: {answer}"
        );
    }
}

#[test]
fn stable_math_requires_its_own_contract_and_unshadowed_bindings() {
    use parity_core::{Intrinsics, lower_module};
    for call in ["Math.hypot(x,2)", "10 ** x", "Object.is(x,-0)"] {
        for policy in [Intrinsics::None, Intrinsics::MathMax, Intrinsics::Numeric] {
            assert!(
                lower_module(
                    &format!("const f=x=>{call};"),
                    Language::JavaScript,
                    None,
                    policy
                )
                .is_err()
            );
        }
    }
    for source in [
        "const f=Object=>Object.is(0,1);",
        "const f=x=>{const Object=x;return Object.is(x,0)};",
        "const Object=0; function f(x){return Object.is(x,0)}",
        "const f=x=>Object.is(...x,2);",
        "const f=x=>Object.is(x);",
        "const f=x=>Math.hypot(x,2,3);",
        "const f=x=>Math.hypot?.(x,2);",
        "const f=x=>Math.hypot(x,'2');",
        "const f=x=>x ** 10;",
        "const f=x=>9 ** x;",
        "const f=x=>10 ** '2';",
    ] {
        assert!(
            lower_module(
                source,
                Language::JavaScript,
                Some("f"),
                Intrinsics::StableMath
            )
            .is_err(),
            "{source}"
        );
    }
}
