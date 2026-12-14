use parity_core::{
    async_exit::{AsyncExit, Completion, MAX_AWAITS},
    promise::{Link, Plan, Scenario, Source},
};
use serde_json::{Value, json};
use std::{
    fmt::Write as _,
    io::Write,
    process::{Command, Stdio},
};

const ORACLE: &str = r"
const answers = [];
async function test(fn) {
  for(const source of ['fulfilled','rejected','throwing_then']) {
    for(const throws of [false,true]) {
      let checkpoints=0;
      const calls=[];
      let then_gets=0;
      const promise=source==='rejected'?Promise.reject(2):Promise.resolve(1);
      if(source==='throwing_then') Object.defineProperty(promise,'then',{get(){then_gets++;throw -1;}});
      function handler(slot) {
        return function apply(argument) {
          calls.push({slot,argument,checkpoints});
          if (throws) throw -10-slot;
          return argument+1+slot;
        };
      }
      function record(rejected,value) {
        answers.push({rejected,value,calls,checkpoints,then_gets});
      }
      const done=fn(promise,handler(1),handler(2)).then(v=>record(false,v),e=>record(true,e));
      function tick(){if(++checkpoints<20) queueMicrotask(tick)}
      queueMicrotask(tick);
      await done;
    }
  }
}
";

fn run(engine: &str, source: &str, expected: &[Value]) {
    let mut child = Command::new("timeout")
        .args(["15", engine])
        .args(if engine == "node" {
            &["--permission", "--input-type=module", "-"][..]
        } else {
            &["--no-install", "-"][..]
        })
        .env_remove("NODE_OPTIONS")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .unwrap();
    child
        .stdin
        .take()
        .unwrap()
        .write_all(source.as_bytes())
        .unwrap();
    let out = child.wait_with_output().unwrap();
    assert!(out.status.success());
    let actual: Vec<Value> = serde_json::from_slice(&out.stdout).unwrap();
    assert_eq!(expected.len(), actual.len());
    for (i, (a, b)) in actual.iter().zip(expected).enumerate() {
        assert_eq!(a, b, "{engine} scenario {i}");
    }
}

#[test]
fn reaction_forecasts_match_native_calls_and_microtask_interleaving() {
    let ok = Link::Then {
        fulfill: Some(1),
        reject: None,
    };
    let pair = Link::Then {
        fulfill: Some(1),
        reject: Some(2),
    };
    let pass = Link::Then {
        fulfill: None,
        reject: None,
    };
    let fail = Link::Catch { reject: 2 };
    let mut program = ORACLE.to_owned();
    let mut expected = vec![];
    for (suffix, links) in [
        (String::new(), vec![]),
        (".then()".into(), vec![pass]),
        (".then(a)".into(), vec![ok]),
        (".then(a,b)".into(), vec![pair]),
        (".catch(b)".into(), vec![fail]),
        (".then(a).catch(b)".into(), vec![ok, fail]),
        (".catch(b).then(a)".into(), vec![fail, ok]),
        (".then(a,b).then().catch(b)".into(), vec![pair, pass, fail]),
        (
            ".then(a).catch(b)".repeat(4),
            vec![ok, fail, ok, fail, ok, fail, ok, fail],
        ),
    ] {
        for after_await in [None, Some(1)] {
            let input = if after_await.is_some() {
                format!("a(await p{suffix})")
            } else {
                format!("p{suffix}")
            };
            for awaits in 0..=MAX_AWAITS - u8::from(after_await.is_some()) {
                let plan = Plan {
                    links: links.clone(),
                    after_await,
                    exit: AsyncExit {
                        awaits,
                        completion: Completion::Return,
                    },
                };
                let prefix = "await ".repeat(usize::from(awaits));
                writeln!(
                    program,
                    "await test(async function f(p,a,b){{return {prefix}{input}}});"
                )
                .unwrap();
                for source in [Source::Fulfilled, Source::Rejected, Source::ThrowingThen] {
                    for handlers_throw in [false, true] {
                        let scenario = Scenario {
                            source,
                            handlers_throw,
                        };
                        expected.push(json!(plan.predict(0, 3, scenario).unwrap()));
                    }
                }
            }
        }
    }
    program.push_str("console.log(JSON.stringify(answers))");
    for engine in ["node", "bun"] {
        run(engine, &program, &expected);
    }
}
