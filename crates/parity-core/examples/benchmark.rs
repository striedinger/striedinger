//! Reproducible in-process parsing/lowering and SMT generation throughput; no solver included.
use parity_core::{Domain, Language, lower, obligation};
use std::{hint::black_box, time::Instant};
fn main() {
    let source = "function selector(a:number,b:number) {const mask=a&b; return mask | (a^b);}";
    let candidate = lower("const f=(a,b)=>a|b;", Language::TypeScript, false).unwrap();
    for count in [100, 1000, 10000] {
        let start = Instant::now();
        for _ in 0..count {
            black_box(lower(black_box(source), Language::TypeScript, false).unwrap());
        }
        let parsing_ms = start.elapsed().as_secs_f64() * 1000.0;
        let function = lower(source, Language::TypeScript, false).unwrap();
        let start = Instant::now();
        for _ in 0..count {
            black_box(
                obligation(
                    black_box(&function),
                    &candidate,
                    &[Domain::Number, Domain::Number],
                    5000,
                )
                .unwrap(),
            );
        }
        let encoding_ms = start.elapsed().as_secs_f64() * 1000.0;
        println!(
            "{{\"functions\":{count},\"parsing_lowering_ms\":{parsing_ms},\"smt_encoding_ms\":{encoding_ms}}}"
        );
    }
}
