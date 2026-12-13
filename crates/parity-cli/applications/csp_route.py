import argparse
import base64
import json
from pathlib import Path
import shutil
import subprocess
import tempfile
from time import monotonic

from jsonschema import ValidationError

from csp_traces import ACTIONS, DEPTH, check_reference, compare, parse, plan
from home_evidence import matched_site
from home_gate import CANDIDATE, HERE, ORIGINAL, ROOT, SNAPSHOTS, digest, git, write
from home_verdict import store, validators


SCHEMA = "parity.csp-route.v2"
FLAGS = ["--routes", "--assume-string-intrinsics", "--assume-array-intrinsics"]
ROUTE = "app/csp-report/route.js"
CLIENT = "lib/client-identifier.js"
PINS = (
    ("20f48ff2d8188031436f3928896f3c309013daaf1acca1b469121513ae055616",
     "d67a706e18b5f1602a23b5b8796ffc3ad69a4021cf402f9850e4301005ddd9ce"),
    ("6b031ab4665448ba959504d80c4d54c5ff151ebf8e32a33c733f2752126c03ed",
     "e75947c704a00339804f3cbd68e6e85bc5c027b3105fbbd6a5436b3967ced020"),
)


def pin(hashes):
    return digest(json.dumps(hashes, sort_keys=True).encode())


def inventory(report, opted_in):
    if (report["snapshot_sha256"] != SNAPSHOTS or report["origin"]["commit"] != ORIGINAL
            or report["origin"]["root"] != "apps/web" or report["status"] != "UNSUPPORTED"):
        raise ValueError("Unexpected historical comparison")
    profile = "isolated-esm-string-v2+array-callbacks-v2" if opted_in else "isolated-esm-runtime-v3"
    if report["semantic_model"] != profile:
        raise ValueError("Unexpected runtime assumptions")
    row, = (entry for entry in report["routes"]["by_entry"] if entry["path"] == ROUTE)
    open_paths = [ROUTE] if opted_in else [ROUTE, CLIENT]
    if (row["present"] != [True, True] or row["modules"] != 6 or row["different"]
            or row["unresolved"] != open_paths or len(row["changed"]) != 6):
        raise ValueError("Unexpected route inventory")
    edits = [c for c in report["changes"] if c["runtime_path"] in row["changed"]]
    if len(edits) != 6:
        raise ValueError("Incomplete route changes")
    for i, tree in enumerate(report["routes"]["trees"]):
        if tree["entries"][ROUTE]["modules"] != row["changed"]:
            raise ValueError("Route dependencies changed")
        for key, expected in zip(("source_sha256", "emitted_sha256"), PINS[i], strict=True):
            if pin({c["runtime_path"]: c[key][i] for c in edits}) != expected:
                raise ValueError("Unexpected route snapshot")
    for change in edits:
        name = change["runtime_path"]
        expected = "selector" if name in open_paths else (
            "array_callback_equivalence" if name == CLIENT else "byte_identity")
        status = "UNSUPPORTED" if name in open_paths else "PROVEN_EQUIVALENT"
        if change["method"] != expected or change["status"] != status:
            raise ValueError("Unexpected verification evidence for " + name)
    return row


def scan(folder, opted_in):
    flags = FLAGS if opted_in else ["--routes"]
    proc = subprocess.run([ROOT / "target/release/parity", "emission", "--runtime",
                           *flags, "--against", ORIGINAL, "--root", "apps/web"],
                          cwd=ROOT, stdout=subprocess.PIPE, timeout=300)
    report = json.loads(proc.stdout)
    validators()["runtime"].validate(report)
    if proc.returncode != 2:
        raise ValueError("Expected open web obligations")
    (folder / ("conditional.json" if opted_in else "runtime.json")).write_bytes(proc.stdout)
    return report, inventory(report, opted_in)


def compile_route(root, compiler, names, index):
    ref = (ORIGINAL, CANDIDATE)[index]
    sources = {name: git("cat-file", "blob", ref + ":apps/web/" + name.removesuffix(".js") + ".ts")
               for name in names}
    return compile_pinned(root, compiler, sources, PINS[index])


def compile_pinned(root, compiler, sources, pins):
    if pin({name: digest(raw) for name, raw in sources.items()}) != pins[0]:
        raise ValueError("Unexpected route source")
    files = []
    for name, raw in sources.items():
        files.append("source/" + name.removesuffix(".js") + ".ts")
        write(root / files[-1], raw.decode())
    store(root / "tsconfig.json", {"files": files, "compilerOptions": compiler["options"]})
    subprocess.run(["pnpm", "exec", "tsc", "-p", root / "tsconfig.json"],
                   check=True, cwd=ROOT, timeout=60, stdout=subprocess.PIPE)
    modules = {name: root / "out" / name for name in sources}
    if pin({name: digest(path.read_bytes()) for name, path in modules.items()}) != pins[1]:
        raise ValueError("Unexpected replay bytes")
    return modules


def execute(folder, modules, schedule, harness):
    write(folder / "package.json", '{"type":"module"}')
    for package, exports, code in [
        ("server-only", '"./index.js"', ""),
        ("next", '{"./headers":"./index.js"}', 'export function headers(){throw Error("Ambient headers unavailable")}'),
    ]:
        directory = folder / "node_modules" / package
        write(directory / "package.json", '{"type":"module","exports":' + exports + '}')
        write(directory / "index.js", code)
    for index in range(len(schedule["sequences"])):
        for name, path in modules.items():
            dest = folder / str(index) / name.removesuffix(".js")
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.hardlink_to(path)
    store(folder / "requests.json", schedule)
    (folder / "run.mjs").write_bytes(harness)
    proc = subprocess.run(["/usr/bin/prlimit", "--cpu=40", "--as=8589934592", "--nofile=128", "--",
                           shutil.which("node"), "--permission", "--allow-fs-read=" + str(folder),
                           "--max-old-space-size=384", "run.mjs"],
                          cwd=folder, env={"TZ": "UTC", "NODE_ENV": "production"},
                          capture_output=True, timeout=60)
    if proc.returncode:
        raise ValueError("Route execution failed " + proc.stderr[-700:].decode(errors="replace"))
    return parse(proc.stdout, proc.stderr, schedule)


def validate_traces(schedule, sides):
    witness = compare(schedule, sides)
    for side in sides:
        check_reference(schedule, side)
    if witness["status"] != "NOT_EQUIVALENT" or not witness["subscriber"]:
        raise ValueError("Expected the pinned subscriber difference after matching ordinary traces")
    a, b = witness["original"], witness["candidate"]
    line = base64.b64decode(a["stderr_base64"], validate=True).decode()
    if (not line.endswith("\n") or a["warnings"] != [[line[:-1]]] or dict(a, warnings=[]) != b
            or any(step["warnings"] for side in sides for steps in side["results"][:-1] for step in steps)):
        raise ValueError("Unexpected warning trace")
    return witness


def group_schedule(schedule):
    return {"sequences": [["legacy"]], "requests": {"legacy": schedule["requests"]["legacy"]},
            "subscriber": None, "grouped": True}


def grouped_witness(grouped, sides):
    left, right = grouped
    ((a,),) = left["results"]
    ((b,),) = right["results"]
    baseline = sides[0]["results"][0][0]
    line = base64.b64decode(baseline["stderr_base64"], validate=True)
    if (not line.startswith(b"{") or not line.endswith(b"\n") or b != baseline or baseline["warnings"]
            or a != dict(b, stderr_base64=base64.b64encode(b"  " + line).decode())
            or any(result["node"] != sides[0]["node"] for result in grouped)):
        raise ValueError("Expected only two additional spaces on grouped console output")
    return {"status": "NOT_EQUIVALENT", "actions": ["legacy"], "subscriber": False, "grouped": True,
            "original": a, "candidate": b}


def verify_rules(folder, alternate):
    artifacts = []
    for key, name in (("unicode_run_rule", "UnicodeRuns"), ("array_callback_rule", "ArrayCallbacks")):
        rule = alternate[key]
        path = "crates/parity-core/proofs/" + name + ".lean"
        proc = subprocess.run([ROOT / "target/release/parity", "verify-proof", path], cwd=ROOT,
                              stdout=subprocess.PIPE, timeout=60, check=True)
        proof = json.loads(proc.stdout)
        artifact, = proof["proof_artifacts"]
        if (proof["status"] != "PROVEN_EQUIVALENT" or artifact["axioms"] != []
                or any(rule[k] != artifact[k] for k in ("theorem", "sha256"))):
            raise ValueError("Unexpected theorem dependency or digest")
        artifacts.append(artifact)
        (folder / (name + ".json")).write_bytes(proc.stdout)
    return artifacts


def trace_proof(folder, report, entry):
    artifact = folder / "stderr.lean"
    proc = subprocess.run([ROOT / "target/release/parity", "prove-stderr", "--emit-lean", artifact,
                           *FLAGS, "--against", ORIGINAL, "--root", "apps/web"],
                          stdout=subprocess.PIPE, cwd=ROOT, timeout=300, check=True)
    proof = json.loads(proc.stdout)
    validators()["stderr-proof"].validate(proof)
    (folder / "stderr.json").write_bytes(proc.stdout)
    edits = {row["runtime_path"]: row for row in report["changes"] if row["runtime_path"] in entry["changed"]}
    sites, receipt = matched_site(report, edits, "stderr", proof, artifact.read_bytes(), ROUTE)
    if ([s["sink"] for s in sites] != ["warn", "write"] or [s["suffix"] for s in sites] != [[], [10]]
            or entry["unresolved"] != [ROUTE] or sorted(edits) != entry["changed"]):
        raise ValueError("Expected the pinned warning and a single LF write")
    return {
        "scope": "Sequential POST module under the modeled no-subscriber stream contract. No Next transport.",
        "observable_equivalence": "Same modeled completion, external events, stderr lines and state for every finite prefix.",
        "input_domain": "Corresponding requests, initial state and common environment steps, including external choices.",
        "assumptions": report["assumptions"] + proof["assumptions"],
        "methods": {k: "stderr_trace" if k == ROUTE else v["method"] for k, v in edits.items()},
        "trace": receipt, "model_sha256": proof["model_sha256"],
        "trusted_computing_base": report["trusted_computing_base"] + proof["trusted_computing_base"],
        "limitations": ["The kernel checks the logging substitution over a shared machine.",
                        "Module composition, the shared machine abstraction and the stream contract are trusted.",
                        "No proof that production meets those assumptions. The subscriber case violates the contract."],
    }


def run(folder):
    start = monotonic()
    default, entry = scan(folder, False)
    alternate, conditional = scan(folder, True)
    if any(default[key] != alternate[key] for key in ("emitted_snapshot_sha256", "compiler", "parity")):
        raise ValueError("Different compiler outputs")
    scanned = monotonic()
    artifacts = verify_rules(folder, alternate)
    ordinary = trace_proof(folder, alternate, conditional)
    checked = monotonic()
    schedule = plan()
    store(folder / "requests.json", schedule)
    harness = (HERE / "csp.mjs.fixture").read_bytes()
    grouped_plan = group_schedule(schedule)
    store(folder / "grouped.json", grouped_plan)
    sides = []
    grouped = []
    for i, name in enumerate(("before", "after")):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            modules = compile_route(root, default["compiler"], entry["changed"], i)
            result = execute(root / "replay", modules, schedule, harness)
            store(folder / (name + ".json"), result)
            sides.append(result)
            grouped.append(execute(root / "grouped", modules, grouped_plan, harness))
    witness = validate_traces(schedule, sides)
    if sides[0]["node"] != "v26.13.1":
        raise ValueError("Expected the modeled Node runtime")
    return {
        "schema_version": SCHEMA, "status": witness["status"], "application_status": default["status"],
        "scope": "Pinned POST module with either a Node console.warn subscriber or one active console group.",
        "commits": [ORIGINAL, CANDIDATE], "snapshot_sha256": SNAPSHOTS,
        "default_entry": entry, "conditional_entry": conditional,
        "default_assumptions": default["assumptions"], "conditional_assumptions": alternate["assumptions"],
        "counterexample": witness, "grouped_counterexample": grouped_witness(grouped, sides), "node": sides[0]["node"],
        "bounded": {"status": "BOUNDED_EQUIVALENT", "alphabet": ACTIONS, "max_requests": DEPTH,
                    "sequences": schedule["complete"], "requests": sum(map(len, schedule["sequences"][:schedule["complete"]])),
                    "observables": ["status", "response headers", "response bytes", "stderr bytes per request"]},
        "additional_sequences": {"status": "TESTED_ONLY", "lengths": list(map(len, schedule["sequences"][-3:-1]))},
        "assumptions": [
            "Fresh ESM instances per sequence, sequential Fetch Requests, fixed clock and local rate limit only.",
            "Production server-only marker erased and ambient next/headers unavailable.",
            "Only the last sequence in requests.json subscribes to console.warn. A different fresh process opens a group without subscribing."
        ],
        "limitations": ["No Next transport, production deployment, durable rate limiter, concurrency or general route proof.",
                        "Lean checks abstract runs and forwarding. Rust extraction and the end anchor argument remain trusted."],
        "trusted_computing_base": ["Git and pinned sources", "Parity, TypeScript, Oxc and Lean 4 kernel", "Node, Python and the replay harness"],
        "abstract_lemmas": artifacts, "conditional_projection": ordinary,
        "harness_sha256": digest(harness),
        "files_sha256": {p.name: digest(p.read_bytes()) for p in sorted(folder.glob("*.json"))},
        "seconds": {"scans": scanned - start, "proofs_including_rescan": checked - scanned, "compile_and_replay": monotonic() - checked},
    }


def main():
    parser = argparse.ArgumentParser(description="Check pinned CSP route traces with a separate subscriber observation")
    parser.add_argument("--output", type=Path, required=True)
    folder = parser.parse_args().output.resolve()
    try:
        if folder.is_relative_to(ROOT / "apps/web"):
            raise ValueError("Choose an output directory outside apps/web")
        folder.mkdir(parents=True)
        report = run(folder)
        store(folder / "verdict.json", report)
    except (OSError, ValueError, TypeError, IndexError, KeyError, ValidationError, subprocess.SubprocessError) as error:
        print(json.dumps({"schema_version": SCHEMA, "status": "INCONCLUSIVE",
                          "diagnostic": str(error)[:1000] or type(error).__name__}))
        return 2
    print(json.dumps(report, indent=2))
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
