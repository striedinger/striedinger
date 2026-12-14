from copy import deepcopy
from hashlib import sha256
import json
import subprocess

from async_completion_cases import proof_check
from pr_gate import validators


PAIRS = [
    ("(p || q).then(a,b).catch(a)", "(p ? p : q).then(a,b).catch(a)"),
    ("p.then(a)", "a(await p)"),
    ("await p.then(a)", "await a(await p)"),
    ("p.then(a,b)", "p.then(a)"),
    ("p.then(a,b).catch(b)", "p.then(a,b).then()"),
    ("await p.then(a).then(b)", "await p.then(b).then(a)"),
    ("p.catch(b)", "p.then()"),
]


OBSERVE = """
const results = [];
for (const [fn, inputs] of trials) {
  let then_gets = 0;
  let checkpoints = 0;
  const calls = [];
  const args = inputs.map((input, slot) => {
    if (input.kind === "handler") return argument => {
      calls.push({argument, slot, checkpoints});
      if (input.throws) throw -10-slot;
      return argument+slot+1;
    };
    const p = input.source === "rejected" ? Promise.reject(2) : Promise.resolve(1);
    if (input.source === "throwing_then") {
      Object.defineProperty(p, "then", {get() { then_gets++; throw -1; }});
    }
    return p;
  });
  function log(rejected, value) {
    results.push({rejected, value, checkpoints, then_gets, calls});
  }
  const done = fn(...args).then(v=>log(false,v), e=>log(true,e));
  function next() { if (++checkpoints < 20) queueMicrotask(next); }
  queueMicrotask(next);
  await done;
}
console.log(JSON.stringify(results));
"""


def check_reactions(cli, folder, compile_views):
    root = folder / "reaction-checks"
    paths = [root / "before", root / "after"]
    files = []
    for side, path in enumerate(paths):
        path.mkdir(parents=True)
        target = path / "chains.ts"
        target.write_text("\n".join(
            f"export async function f{i}(p: Promise<number>, q: unknown, a: Function, b: Function) {{return {pair[side]}}}"
            for i, pair in enumerate(PAIRS)))
        files.append(target)
    compile_views(root, files)
    digest = proof_check(cli, root, "Reaction")
    validator = validators()["runtime"]
    for roots in [paths, paths[::-1]]:
        proc = subprocess.run([cli, "emission", "--runtime", *roots], capture_output=True, timeout=45)
        data = json.loads(proc.stdout)
        validator.validate(data)
        if proc.returncode != 1 or data["status"] != "NOT_EQUIVALENT":
            raise RuntimeError(data["coverage"])
        report = data["selector_evidence"]
        change, = report["changes"]
        control, *entries = change["obligations"]
        if (control["status"] != "SOLVER_VERIFIED" or report["promise_rule"]["sha256"] != digest
                or report["resource_usage"]["promise_replays"] != len(PAIRS)-1
                or report["resource_usage"]["solver_invocations"] != 1):
            raise RuntimeError(report["resource_usage"])
        trials = []
        for index, entry in enumerate(entries, 1):
            witness, = entry["counterexamples"]
            if entry["name"] != f"f{index}" or witness["original"] == witness["candidate"]:
                raise RuntimeError(entry)
            trials.append(f'[f{index},{json.dumps(witness["inputs"])}]')
        for path, side, observed in zip(roots, ["original", "candidate"], change["sha256"], strict=True):
            source = (root / "output" / path.name / "chains.js").read_bytes()
            if observed != sha256(source).hexdigest():
                raise RuntimeError("Mismatched TypeScript output")
            driver = root / "replay.mjs"
            driver.write_bytes(source + ("\nconst trials = [" + ",".join(trials) + "];\n" + OBSERVE).encode())
            expected = [e["counterexamples"][0][side] for e in entries]
            for engine in (["node", "--permission", "--allow-fs-read=" + str(driver)], ["bun", "--no-install"]):
                actual = json.loads(subprocess.check_output([*engine, driver], timeout=10))
                if actual != expected:
                    raise RuntimeError((engine, actual, expected))
        for case in ["call", "trace", "proof"]:
            bad = deepcopy(data)
            evidence = bad["selector_evidence"]
            checks = evidence["changes"][0]["obligations"]
            if case == "call":
                checks[0]["ir"]["promise_plans"][0]["links"].pop()
            elif case == "trace":
                del checks[1]["counterexamples"][0]["candidate"]["calls"]
            else:
                evidence["promise_rule"]["checked_during_comparison"] = True
            if validator.is_valid(bad):
                raise RuntimeError("Accepted inconsistent reaction evidence")
    print("Checked paired reaction plans, 12 directional Promise witnesses and proof integrity against TypeScript output in Node and Bun")
