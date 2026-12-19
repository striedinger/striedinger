import json
import platform
import statistics
import subprocess
import sys
import tempfile
import time
from pathlib import Path

root = Path(__file__).resolve().parents[3]
cli = root / "target/release/parity"
runs = int(sys.argv[1]) if len(sys.argv) == 2 else 5
if runs < 1:
    raise ValueError("expected at least one run")


def measure(directory, name, args, status):
    samples = []
    for _ in range(runs):
        start = time.perf_counter_ns()
        completed = subprocess.run([cli, *args], cwd=directory, capture_output=True, timeout=120)
        samples.append(round((time.perf_counter_ns() - start) / 1e6, 2))
        result = json.loads(completed.stdout)
        expected = {"SOLVER_VERIFIED": 0, "MODEL_CHECKED": 0, "VIOLATED": 1, "UNSUPPORTED": 2}
        if result["status"] != status or completed.returncode != expected[status]:
            raise RuntimeError((name, result.get("diagnostic"), result["status"]))
    print(json.dumps(dict(name=name, status=status, median_ms=statistics.median(samples),
                          samples_ms=samples, coverage=result["coverage"], tools=result["tool_versions"])))


print(json.dumps(dict(host=platform.platform(), runs=runs)))
with tempfile.TemporaryDirectory() as directory:
    here = Path(directory)
    app = here / "src"
    subprocess.run(["git", "init", "-q", app], check=True)
    (app / "lib.ts").write_text("export const flip=x=>!x;")
    (app / "index.ts").write_text("import {flip as inv} from './lib.js'; export const flag=x=>inv(x);")
    (here / "contract.ts").write_text("const ok=(r,x)=>r===!x; export const ensures_flip=(r,x)=>ok(r,x); export const ensures_flag=(r,x)=>ok(r,x);")
    measure(here, "imports", ["verify", "--root", "src", "--spec", "contract.ts"], "SOLVER_VERIFIED")
    (here / "field.ts").write_text("export const read=x=>x.count;")
    measure(here, "nullable", ["verify", "field.ts", "--nullable-field", "count"], "VIOLATED")
    (here / "step.ts").write_text("export const step=(s,e)=>({active:!s.active,n:e?1:0});")
    (here / "spec.ts").write_text("export const initial_step=()=>({active:false,n:0}); export const invariant_step=s=>s.n>=0; export const eventually_step=s=>s.active;")
    model = ["model", "step.ts", "--spec", "spec.ts", "--boolean-actions", "--infer"]
    measure(here, "infer", model, "MODEL_CHECKED")
    subprocess.run([cli, *model, "--emit-lean", "graph.lean"], cwd=here, stdout=subprocess.DEVNULL, check=True, timeout=30)
    measure(here, "recheck", [*model, "--check-lean", "graph.lean"], "MODEL_CHECKED")
    (here / "step.ts").write_text("""
        export const start_a=s=>[s[0],s[0],s[2]];
        export const resume_a=s=>[s[1]+1,s[1],s[2]+1];
        export const start_b=s=>[s[0]+1,s[1],s[2]+1];
        export const resume_b=s=>[s[0],s[1],s[2]];
    """)
    (here / "spec.ts").write_text("export const initial_shared=()=>[0,0,0]; export const invariant_shared=s=>s[0]===s[2];")
    measure(here, "lost-update", [*model, "--tasks"], "VIOLATED")
