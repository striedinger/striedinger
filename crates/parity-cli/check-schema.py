import os
import json
from pathlib import Path
import subprocess
import tempfile

from jsonschema import Draft202012Validator

directory = Path(__file__).resolve().parent
schema = json.loads((directory / "result.schema.json").read_text())
Draft202012Validator.check_schema(schema)
validator = Draft202012Validator(schema)
cli = directory.parents[1] / "target/debug/parity"
core = directory.parent / "parity-core"


def check(code, status, *args):
    output = subprocess.run([cli, *args], capture_output=True, timeout=30)
    report = json.loads(output.stdout)
    validator.validate(report)
    if output.returncode != code or report["status"] != status:
        raise RuntimeError(report)
    if "evidence_kind" in report:
        incomplete = report.copy()
        del incomplete["evidence_kind"]
        if validator.is_valid(incomplete):
            raise RuntimeError("missing evidence kind accepted")
    return report


def pair(name, domain):
    return [
        "compare",
        core / f"corpus/{name}-original.ts.fixture",
        core / f"corpus/{name}-candidate.ts.fixture",
        "--domain",
        domain,
    ]


bitwise = pair("bitwise", "number,number")
check(0, "SOLVER_VERIFIED", *bitwise)
check(1, "NOT_EQUIVALENT", *pair("nullish", "number-undefined"))
automatic = check(0, "SOLVER_VERIFIED", *bitwise[:-2])
if automatic["domain_source"] != "default" or validator.is_valid(dict(automatic, input_domain=["number"] * 2)):
    raise RuntimeError("a default comparison must cover every modeled primitive")
check(1, "NOT_EQUIVALENT", *pair("nullish", "number-undefined")[:-2])
check(2, "INCONCLUSIVE", *bitwise, "--domain", "number")
guard = check(0, "PROVEN_EQUIVALENT", "verify-proof", core / "proofs/JsxGuard.lean")
if guard["proof_artifacts"][0]["axioms"] or validator.is_valid(dict(guard, scope="source equivalence")):
    raise RuntimeError("unexpected JSX theorem dependencies or scope")
exchange = check(0, "PROVEN_EQUIVALENT", "verify-proof", core / "proofs/StrictSwap.lean")
if exchange["proof_artifacts"][0]["axioms"] or validator.is_valid(dict(exchange, scope="source equivalence")):
    raise RuntimeError("unexpected swap theorem dependencies or scope")
forecast = check(0, "PROVEN_EQUIVALENT", "verify-proof", core / "proofs/BatchEntry.lean")
if forecast["proof_artifacts"][0]["axioms"] or validator.is_valid(dict(forecast, scope="source equivalence")):
    raise RuntimeError("unexpected batch theorem dependencies or scope")
schedules = check(0, "PROVEN_EQUIVALENT", "verify-proof", core / "proofs/BatchEffects.lean")
if schedules["proof_artifacts"][0]["axioms"] or validator.is_valid(dict(schedules, scope="source equivalence")):
    raise RuntimeError("unexpected effect theorem dependencies or scope")
bindings = check(0, "PROVEN_EQUIVALENT", "verify-proof", core / "proofs/DataProps.lean")
if bindings["proof_artifacts"][0]["axioms"] or validator.is_valid(dict(bindings, scope="source equivalence")):
    raise RuntimeError("unexpected data binding theorem dependencies or scope")
forwarding = check(0, "PROVEN_EQUIVALENT", "verify-proof", core / "proofs/ArrayCallbacks.lean")
if forwarding["proof_artifacts"][0]["axioms"] or validator.is_valid(dict(forwarding, scope="source equivalence")):
    raise RuntimeError("unexpected array callback theorem dependencies or scope")
read_order = check(0, "PROVEN_EQUIVALENT", "verify-proof", core / "proofs/ArrayForward.lean")
if read_order["proof_artifacts"][0]["axioms"] or validator.is_valid(dict(read_order, scope="source equivalence")):
    raise RuntimeError("unexpected argument read theorem dependencies or scope")
order = check(0, "PROVEN_EQUIVALENT", "verify-proof", core / "proofs/JsxOrder.lean")
if order["proof_artifacts"][0]["axioms"] or validator.is_valid(dict(order, scope="source equivalence")):
    raise RuntimeError("unexpected numeric order theorem dependencies or scope")
paths = check(0, "PROVEN_EQUIVALENT", "verify-proof", core / "proofs/JsxPaths.lean")
if paths["proof_artifacts"][0]["axioms"] or validator.is_valid(dict(paths, scope="source equivalence")):
    raise RuntimeError("unexpected path theorem dependencies or scope")
resolution = check(0, "PROVEN_EQUIVALENT", "verify-proof", core / "proofs/PackageResolution.lean")
if resolution["proof_artifacts"][0]["axioms"] or validator.is_valid(dict(resolution, scope="source equivalence")):
    raise RuntimeError("unexpected export resolution theorem dependencies or scope")
package = check(0, "PROVEN_EQUIVALENT", "verify-proof", core / "proofs/Package.lean")
if package["proof_artifacts"][0]["axioms"] or validator.is_valid(dict(package, scope="source equivalence")):
    raise RuntimeError("unexpected public entry theorem dependencies or scope")
initialization = check(0, "PROVEN_EQUIVALENT", "verify-proof", core / "proofs/Initialization.lean")
if initialization["proof_artifacts"][0]["axioms"] or validator.is_valid(dict(initialization, scope="source equivalence")):
    raise RuntimeError("unexpected initialization theorem dependencies or scope")
closed = check(0, "PROVEN_EQUIVALENT", "verify-proof", core / "proofs/ClosedBinding.lean")
if closed["proof_artifacts"][0]["axioms"] or validator.is_valid(dict(closed, scope="source equivalence")):
    raise RuntimeError("unexpected closed binding dependencies or scope")
guarded = check(0, "PROVEN_EQUIVALENT", "verify-proof", core / "proofs/GuardedCalls.lean")
if guarded["proof_artifacts"][0]["axioms"] or validator.is_valid(dict(guarded, scope="source equivalence")):
    raise RuntimeError("unexpected primitive call theorem dependencies or scope")
links = check(0, "PROVEN_EQUIVALENT", "verify-proof", core / "proofs/EsmLinks.lean")
if links["proof_artifacts"][0]["axioms"] or validator.is_valid(dict(links, scope="source equivalence")):
    raise RuntimeError("unexpected module linking theorem dependencies or scope")
discard = check(0, "PROVEN_EQUIVALENT", "verify-proof", core / "proofs/Discard.lean")
if discard["proof_artifacts"][0]["axioms"] or validator.is_valid(dict(discard, scope="source equivalence")):
    raise RuntimeError("unexpected discarded returns theorem dependencies or scope")
query = check(0, "PROVEN_EQUIVALENT", "verify-proof", core / "proofs/SearchParam.lean")
if query["proof_artifacts"][0]["axioms"] or validator.is_valid(dict(query, scope="source equivalence")):
    raise RuntimeError("unexpected query theorem dependencies or scope")
loader = check(0, "PROVEN_EQUIVALENT", "verify-proof", core / "proofs/QueryLoader.lean")
if loader["proof_artifacts"][0]["axioms"] or validator.is_valid(dict(loader, scope="source equivalence")):
    raise RuntimeError("unexpected loader theorem dependencies or scope")
callback = check(0, "PROVEN_EQUIVALENT", "verify-proof", core / "proofs/Callback.lean")
if callback["proof_artifacts"][0]["axioms"] or validator.is_valid(dict(callback, scope="source equivalence")):
    raise RuntimeError("unexpected callback theorem dependencies or scope")
scan = check(0, "PROVEN_EQUIVALENT", "verify-proof", core / "proofs/UnicodeScan.lean")
if scan["proof_artifacts"][0]["axioms"] or validator.is_valid(dict(scan, scope="source equivalence")):
    raise RuntimeError("unexpected Unicode search theorem dependencies or scope")
matches = check(0, "PROVEN_EQUIVALENT", "verify-proof", core / "proofs/UnicodeMatches.lean")
if matches["proof_artifacts"][0]["axioms"] or validator.is_valid(dict(matches, scope="source equivalence")):
    raise RuntimeError("unexpected Unicode match sequence dependencies or scope")
visits = check(0, "PROVEN_EQUIVALENT", "verify-proof", core / "proofs/ListVisits.lean")
if visits["proof_artifacts"][0]["axioms"] or validator.is_valid(dict(visits, scope="application behavior")):
    raise RuntimeError("unexpected visit theorem dependencies or scope")
lists = check(0, "PROVEN_EQUIVALENT", "verify-proof", core / "proofs/ListQueries.lean")
if lists["proof_artifacts"][0]["axioms"] or validator.is_valid(dict(lists, scope="application behavior")):
    raise RuntimeError("unexpected list classifier dependencies or scope")
subtrees = check(0, "PROVEN_EQUIVALENT", "verify-proof", core / "proofs/SubtreeQueries.lean")
if subtrees["proof_artifacts"][0]["axioms"] or validator.is_valid(dict(subtrees, scope="application behavior")):
    raise RuntimeError("unexpected subtree classifier dependencies or scope")
roles = check(0, "PROVEN_EQUIVALENT", "verify-proof", core / "proofs/RoleQueries.lean")
if roles["proof_artifacts"][0]["axioms"] or validator.is_valid(dict(roles, scope="application accessibility")):
    raise RuntimeError("unexpected role classifier dependencies or scope")
letters = check(0, "PROVEN_EQUIVALENT", "verify-proof", core / "proofs/AsciiLetters.lean")
if (letters["proof_artifacts"][0]["axioms"] != ["propext", "Classical.choice", "Quot.sound"]
        or validator.is_valid(dict(letters, scope="application behavior"))):
    raise RuntimeError("unexpected ASCII letter theorem dependencies or scope")
runs = check(0, "PROVEN_EQUIVALENT", "verify-proof", core / "proofs/UnicodeRuns.lean")
if runs["proof_artifacts"][0]["axioms"] or validator.is_valid(dict(runs, scope="source equivalence")):
    raise RuntimeError("unexpected Unicode run theorem dependencies or scope")
join = check(0, "PROVEN_EQUIVALENT", "verify-proof", core / "proofs/Join.lean")
if join["proof_artifacts"][0]["axioms"] != ["propext"] or validator.is_valid(dict(join, scope="source equivalence")):
    raise RuntimeError("unexpected schedule forecast dependencies or scope")
legacy = check(0, "PROVEN_EQUIVALENT", "verify-proof", core / "proofs/Bitwise.lean")
with tempfile.TemporaryDirectory() as folder:
    modified = Path(folder) / "modified.lean"
    modified.write_text((core / "proofs/JsxGuard.lean").read_text().replace("cases truth value <;> rfl", "sorry"))
    check(2, "INCONCLUSIVE", "verify-proof", modified)
    modified.write_text((core / "proofs/StrictSwap.lean").read_text().replace("cases equal a b <;> rfl", "sorry"))
    check(2, "INCONCLUSIVE", "verify-proof", modified)
    modified.write_text((core / "proofs/BatchEntry.lean").read_text().replace("exact ih", "sorry"))
    check(2, "INCONCLUSIVE", "verify-proof", modified)
    modified.write_text((core / "proofs/BatchEffects.lean").read_text().replace("rw [head, tail]", "sorry"))
    check(2, "INCONCLUSIVE", "verify-proof", modified)
    modified.write_text((core / "proofs/SearchParam.lean").read_text().replace("apply sameContinuation", "sorry"))
    check(2, "INCONCLUSIVE", "verify-proof", modified)
    modified.write_text((core / "proofs/QueryLoader.lean").read_text().replace("exact simulate a b rel step _ _ (client q) answers", "sorry"))
    check(2, "INCONCLUSIVE", "verify-proof", modified)
    modified.write_text((core / "proofs/DataProps.lean").read_text().replace("rw [reads]", "sorry"))
    check(2, "INCONCLUSIVE", "verify-proof", modified)
    modified.write_text((core / "proofs/ArrayCallbacks.lean").read_text().replace("rw [left, right]", "sorry"))
    check(2, "INCONCLUSIVE", "verify-proof", modified)
    modified.write_text((core / "proofs/ArrayForward.lean").read_text().replace("rw [evaluate, evaluate, stable next]", "sorry"))
    check(2, "INCONCLUSIVE", "verify-proof", modified)
    modified.write_text((core / "proofs/JsxOrder.lean").read_text().replace("p != 0", "p == 0"))
    check(2, "INCONCLUSIVE", "verify-proof", modified)
    modified.write_text((core / "proofs/JsxPaths.lean").read_text().replace("exact ih _ _", "admit"))
    check(2, "INCONCLUSIVE", "verify-proof", modified)
    modified.write_text((core / "proofs/UnicodeScan.lean").read_text().replace("exact ih (start + 2)", "sorry"))
    check(2, "INCONCLUSIVE", "verify-proof", modified)
    modified.write_text((core / "proofs/ListVisits.lean").read_text().replace("exact ih", "sorry"))
    check(2, "INCONCLUSIVE", "verify-proof", modified)
    modified.write_text((core / "proofs/ListQueries.lean").read_text().replace("exact h", "sorry"))
    check(2, "INCONCLUSIVE", "verify-proof", modified)
    modified.write_text((core / "proofs/SubtreeQueries.lean").read_text().replace("exact ih", "sorry"))
    check(2, "INCONCLUSIVE", "verify-proof", modified)
    modified.write_text((core / "proofs/RoleQueries.lean").read_text().replace("exact h.1 same", "sorry"))
    check(2, "INCONCLUSIVE", "verify-proof", modified)
    modified.write_text((core / "proofs/AsciiLetters.lean").read_text().replace("exact ih", "sorry"))
    check(2, "INCONCLUSIVE", "verify-proof", modified)
    modified.write_text((core / "proofs/UnicodeRuns.lean").read_text().replace("cases next <;> exact ih (offset + 1) (beginRun start offset)", "admit"))
    check(2, "INCONCLUSIVE", "verify-proof", modified)
    modified.write_text((core / "proofs/UnicodeMatches.lean").read_text().replace("exact ih (offset + 2) resume", "sorry"))
    check(2, "INCONCLUSIVE", "verify-proof", modified)
    modified.write_text((core / "proofs/Join.lean").read_text().replace("rw [merge, shift]", "sorry"))
    check(2, "INCONCLUSIVE", "verify-proof", modified)
    modified.write_text((core / "proofs/Callback.lean").read_text().replace("exact ih _", "sorry"))
    check(2, "INCONCLUSIVE", "verify-proof", modified)
    certificate = Path(folder) / "checked.json"
    check(0, "PROVEN_EQUIVALENT", *bitwise, "--proof", certificate)
    bound = check(0, "PROVEN_EQUIVALENT", "verify-proof", certificate, "--emit-lean", Path(folder) / "Checked.lean")
    earlier = bound.copy()
    del earlier["output_encoding"]
    if validator.is_valid(earlier):
        raise RuntimeError("checkedOutput missing its codec evidence")
    old_artifact = dict(bound["proof_artifacts"][0], theorem="Parity.Certificate.checked")
    earlier["proof_artifacts"] = [old_artifact]
    validator.validate(earlier)
    if validator.is_valid(dict(bound, proof_artifacts=[old_artifact])):
        raise RuntimeError("historical v4 proof accepted with output encoding evidence")
    if validator.is_valid(dict(legacy, output_encoding=bound["output_encoding"])):
        raise RuntimeError("raw bitvector theorem accepted with output encoding evidence")
    incomplete = earlier.copy()
    del incomplete["translation_validation"]
    if validator.is_valid(incomplete):
        raise RuntimeError("missing translation evidence accepted")
    incomplete["evidence_kind"] = "lean-number-ir"
    if validator.is_valid(incomplete):
        raise RuntimeError("source proof accepted as historical IR evidence")
    historical = dict(incomplete, proof_artifacts=[dict(incomplete["proof_artifacts"][0], format="parity.certificate.v3")])
    validator.validate(historical)
    bound["proof_artifacts"] = legacy["proof_artifacts"]
    if validator.is_valid(bound):
        raise RuntimeError("raw bitvector evidence accepted as a source certificate")
    original = Path(folder) / "original.ts"
    candidate = Path(folder) / "candidate.js"
    boolean = Path(folder) / "bool.json"
    original.write_text("const f=(x:boolean,y:boolean)=>x?true:y;")
    candidate.write_text("const g=(x,y)=>x||y;")
    logical = check(0, "PROVEN_EQUIVALENT", "compare", original, candidate,
                    "--domain", "boolean,boolean", "--proof", boolean)
    if validator.is_valid(dict(logical, output_encoding=bound["output_encoding"])):
        raise RuntimeError("boolean proof mislabeled as a binary64 output proof")
    if validator.is_valid(dict(logical, input_domain=["number", "boolean"])):
        raise RuntimeError("mixed domains accepted for boolean theorem")

    guarded = Path(folder) / "guarded.json"
    original.write_text("const f=(flag:boolean,x:number,y:number)=>flag?x:y;")
    candidate.write_text("const g=(b,n,m)=>!b?m:n;")
    swap = check(0, "PROVEN_EQUIVALENT", "compare", original, candidate,
                 "--domain", "boolean,number,number", "--proof", guarded)
    for wrong in [["boolean"], ["boolean", "boolean"], ["number", "boolean", "number"]]:
        if validator.is_valid(dict(swap, input_domain=wrong)):
            raise RuntimeError("invalid guarded domain accepted")
    if validator.is_valid(dict(swap, output_encoding=bound["output_encoding"])):
        raise RuntimeError("guarded proof mislabeled as a signed integer output proof")
    candidate.write_text("const g=(b,n,m)=>!b?n:m;")
    check(1, "NOT_EQUIVALENT", "compare", original, candidate, "--domain", "boolean,number,number")
    check(2, "UNSUPPORTED", "compare", original, candidate, "--domain", "boolean,number,number",
          "--proof", Path(folder) / "wrong.json")
    check(2, "INCONCLUSIVE", "verify-proof", guarded, "--original", original, "--candidate", candidate)

    candidate.write_text("const g=(b,n,m)=>!(b)?m:n;")
    rejected = check(2, "UNSUPPORTED", "compare", original, candidate, "--domain", "boolean,number,number",
                     "--proof", Path(folder) / "outside.json")
    if "outside the Lean guarded numeric source grammar" not in rejected["diagnostic"]:
        raise RuntimeError(rejected)

    full_mask = Path(folder) / "mask-all.json"
    full_swap = Path(folder) / "swap-all.json"
    candidate.write_text("const g=(b,n,m)=>!b?m:n;")
    mask_result = check(0, "PROVEN_EQUIVALENT", *bitwise[:-2], "--proof", full_mask)
    swap_result = check(0, "PROVEN_EQUIVALENT", "compare", original, candidate, "--proof", full_swap)
    for full in [mask_result, swap_result]:
        if full["domain_source"] != "default" or full["semantic_model"] != "primitive-inputs-v1":
            raise RuntimeError("proof narrowed the automatic domain")
        if validator.is_valid(dict(full, domain_source="explicit", input_domain=["number"] * 2)):
            raise RuntimeError("mismatched primitive proof inputs")
    if validator.is_valid(dict(swap_result, output_encoding=mask_result["output_encoding"])):
        raise RuntimeError("primitive guard claimed integer output encoding")
    if validator.is_valid(dict(mask_result, proof_artifacts=swap_result["proof_artifacts"])):
        raise RuntimeError("mixed incompatible primitive theorem metadata")

    batch_schema = json.loads((directory / "batch.schema.json").read_text())
    Draft202012Validator.check_schema(batch_schema)
    batch_validator = Draft202012Validator(batch_schema)
    for paths, code in [([boolean, certificate, guarded, full_mask, full_swap], 0), ([boolean, candidate], 2)]:
        run = subprocess.run([cli, "verify-batch", *paths], capture_output=True, timeout=30)
        batch = json.loads(run.stdout)
        batch_validator.validate(batch)
        if run.returncode != code:
            raise RuntimeError(batch)
        if code == 0:
            if batch_validator.is_valid(dict(batch, entries=[])):
                raise RuntimeError("empty proof batch accepted")
            entries = list(batch["entries"])
            entries[2] = dict(entries[2], input_domain=["number", "boolean"])
            if batch_validator.is_valid(dict(batch, entries=entries)):
                raise RuntimeError("batch accepted a numeric guard")
            batch["entries"][0]["proof_artifacts"] = batch["entries"][1]["proof_artifacts"]
            if batch_validator.is_valid(batch):
                raise RuntimeError("batch accepted an inconsistent boolean theorem")

correctness = json.loads((directory / "correctness.schema.json").read_text())
Draft202012Validator.check_schema(correctness)
contracts = Draft202012Validator(correctness)
with tempfile.TemporaryDirectory() as root:
    old = Path(root) / "old.ts"
    new = Path(root) / "new.ts"
    spec = Path(root) / "spec.ts"
    old.write_text("export const step = (s:number) => s;")
    new.write_text("export const step = (s:number) => s === -1 ? 0 : s;")
    spec.write_text("export const requires_step = s => s === -1; export const ensures_step = result => result === 0;")
    for args, code in [
        (["verify", old, "--spec", spec], 1),
        (["refine", old, new, "--spec", spec], 0),
        (["verify", old, "--spec", old], 2),
        (["model", new, "--spec", spec, "--boolean-actions", "--infer", "--emit-lean", Path(root) / "graph.lean"], 0),
    ]:
        if args[0] == "model":
            spec.write_text("export const initial_step = () => -1; export const eventually_step = s => s === 0;")
        output = subprocess.run([cli, *args], capture_output=True, timeout=30)
        report = json.loads(output.stdout)
        contracts.validate(report)
        if output.returncode != code:
            raise RuntimeError(report)
        if args[0] == "model":
            for record, key in [(report, "proof_artifacts"), (report["entries"][0], "inferred")]:
                value = record.pop(key)
                if contracts.is_valid(report):
                    raise RuntimeError(f"missing {key} accepted")
                record[key] = value
        if code == 0:
            report["entries"][0]["obligations"] = []
            if contracts.is_valid(report):
                raise RuntimeError("missing correctness obligations accepted")

boundary_schema = json.loads((directory / "boundaries.schema.json").read_text())
Draft202012Validator.check_schema(boundary_schema)
boundaries = Draft202012Validator(boundary_schema)
with tempfile.TemporaryDirectory() as root:
    subprocess.run(["git", "init", "-q", root], check=True)
    for jsx, code in [("<b/>", 0), ("<input>child</input>", 1), ("<Button/>", 2)]:
        (Path(root) / "view.tsx").write_text(f"export const view=()=>{jsx};")
        out = subprocess.run([cli, "verify", "--root", root, "--boundaries"], capture_output=True, timeout=90)
        report = json.loads(out.stdout)
        boundaries.validate(report)
        if out.returncode != code:
            raise RuntimeError(report)
        if code == 0:
            del report["project"]["modules"]["view.js"]["checks"][0]["span"]
            if boundaries.is_valid(report):
                raise RuntimeError("missing JSX evidence was accepted")

combined_schema = json.loads((directory / "application-contracts.schema.json").read_text())
Draft202012Validator.check_schema(combined_schema)
combined = Draft202012Validator(combined_schema)
with tempfile.TemporaryDirectory() as temp:
    root = Path(temp)
    subprocess.run(["git", "init", "-q", root], check=True)
    (root / "package.json").write_text('{"dependencies":{"react":"19.3.1"}}')
    eager = [
        ('new Map("x:1,y:2".split(",").map(function pair(s){const [k="",v=""]=s.split(":");return [k,v]}))', True),
        ('new Set(["a", ...["b","c"].slice(1)])', True),
        ('new Float32Array([NaN, Infinity, -0]).fill(1)', True),
        ('new TextDecoder("utf-8", {fatal:true})', True),
        ('Object.fromEntries([["a","b"]].map(function swap([a,b]){return [b,a]}))', True),
        ('Math.cos(Math.PI * 2)', True),
        ('new Map([1].map(function bad(x){return x}))', False),
        ('[1].map(function fail(x){throw x})', False),
        ('new TextDecoder("invalid")', False),
        ('new Uint8Array([1n])', False),
        ('Math.sin({valueOf(){throw 1}})', False),
        ('Object.fromEntries([[{toString(){throw 1}},0]])', False),
    ]
    for i, (expression, _) in enumerate(eager):
        (root / f"case{i}.js").write_text(f"export const result={expression};")
    run = subprocess.run([cli, "verify", "--root", root, "--application", "--standard-globals",
                          "--standard-collections", "--browser-globals", "--framework-startup",
                          "--require-initialization"], capture_output=True, timeout=90)
    report = json.loads(run.stdout)
    combined.validate(report)
    if run.returncode != 2:
        raise RuntimeError("eager evaluation must reject unmodeled calls")
    program = ["'use strict';const observed=[];"]
    for i, (expression, normal) in enumerate(eager):
        module = report["project"]["modules"][f"case{i}.js"]
        if (module["initialization"]["closure"] == "MODEL_CHECKED") != normal:
            raise RuntimeError((expression, module))
        program.append(f"try{{void ({expression});observed.push(true)}}catch{{observed.push(false)}}")
    program.append("console.log(JSON.stringify(observed))")
    for engine in ("node", "bun"):
        oracle = subprocess.run([engine, "-e", "\n".join(program)], capture_output=True, check=True, timeout=15)
        if json.loads(oracle.stdout) != [normal for _, normal in eager]:
            raise RuntimeError(("unexpected eager evaluation", engine, oracle.stdout))

with tempfile.TemporaryDirectory() as temp:
    root = Path(temp)
    subprocess.run(["git", "init", "-q", root], check=True)
    (root / "package.json").write_text('{"dependencies":{"react":"19.3.1"}}')
    (root / "keys.ts").write_text('"use client"; export const keys=["a","b"];export function invert(x){return !x}')
    out = subprocess.run([cli, "verify", "--root", root, "--application", "--framework-startup",
                          "--require-initialization"], capture_output=True, timeout=90)
    report = json.loads(out.stdout)
    combined.validate(report)
    if out.returncode or report["phases"]["exports"] != "MODEL_CHECKED":
        raise RuntimeError(report)
    row, = report["files"]
    entry, = [item for item in row["entries"] if "initialized_data" in item]
    for obj, key, invalid in [(report, "semantic_model", "compiled-application-contracts-v27"),
                              (report["policy"], "framework_startup", False),
                              (report["policy"], "require_initialization", False),
                              (report["policy"], "contracts_required", True),
                              (row, "status", "SOLVER_VERIFIED"),
                              (entry, "status", "SOLVER_VERIFIED"),
                              (entry, "initialized_data", -1)]:
        original = obj[key]
        obj[key] = invalid
        if combined.is_valid(report):
            raise RuntimeError(("invalid startup evidence accepted", key))
        obj[key] = original

with tempfile.TemporaryDirectory() as temp:
    root = Path(temp) / "app"
    root.mkdir()
    subprocess.run(["git", "init", "-q", root], check=True)
    spec = Path(temp) / "contract.ts"
    spec.write_text("export const initial_step=()=>false; export const eventually_step=s=>s;")
    for step, code in [("!s", 0), ("s", 1), ("opaque(s)", 2)]:
        (root / "step.ts").write_text(f"export const step=(s,event)=>{step};")
        out = subprocess.run([cli, "verify", "--root", root, "--application",
                              "--boolean-reducer", "step.ts", spec], capture_output=True, timeout=90)
        report = json.loads(out.stdout)
        combined.validate(report)
        if out.returncode != code:
            raise RuntimeError(report)
        if code == 0:
            del report["reducers"][0]["entries"][0]["graph"]
        else:
            report["status"] = "MODEL_CHECKED"
        if combined.is_valid(report):
            raise RuntimeError("incomplete application evidence was accepted")

with tempfile.TemporaryDirectory() as temp:
    root = Path(temp)
    subprocess.run(["git", "init", "-q", root], check=True)
    (root / "package.json").write_text('{"dependencies":{"react":"19.3.1"}}')
    updates = ["x", "!x", "x+1", "x+'a'", "x*2", "x===false", "x?1:2", "x?true:null",
               "typeof x", "+x", "x-0", "~x", "null", "void x", "x||0", "x&&false"]
    initial = ["false", "true", "0", "1", "''", "'a'"]
    cases = [(start, update) for start in initial for update in updates]
    functions = [
        f"function f{i}(){{const [,set]=useState({start});set(x=>{update})}}"
        for i, (start, update) in enumerate(cases)
    ]
    (root / "hooks.ts").write_text("import {useState} from 'react';\n" + "\n".join(functions))
    expressions = [f"typeof ((x=>{update})({start}))" for start, update in cases]
    oracle = subprocess.run(["node", "-e", "console.log(JSON.stringify([" + ",".join(expressions) + "]))"],
                            check=True, capture_output=True, timeout=10)
    out = subprocess.run([cli, "verify", "--root", root, "--application"], capture_output=True, timeout=90)
    report = json.loads(out.stdout)
    combined.validate(report)
    checks = sorted((c for c in report["project"]["modules"]["hooks.js"]["checks"]
                     if c["kind"] == "hook_state"), key=lambda c: c["span"])
    if len(checks) != len(cases) or out.returncode != 1:
        raise RuntimeError("state fixture inventory mismatch")
    for check, expected, case in zip(checks, json.loads(oracle.stdout), cases, strict=True):
        state = check["state"]
        transition, = state["transitions"]
        if (case[1] == "x?true:null"
                or (case[1] == "x||0" and case[0] not in ("0", "1"))
                or (case[1] == "x&&false" and case[0] not in ("true", "false"))):
            if check["status"] != "UNSUPPORTED":
                raise RuntimeError((case, check))
            continue
        if case[1] == "null":
            expected = "null"
        status = "MODEL_CHECKED" if expected == state["invariant"] else "VIOLATED"
        if check["status"] != status or transition["output"] != expected:
            raise RuntimeError((case, check, expected))

with tempfile.TemporaryDirectory() as temp:
    root = Path(temp)
    subprocess.run(["git", "init", "-q", root], check=True)
    (root / "package.json").write_text('{"dependencies":{"react":"19.3.1"}}')
    (root / "entry.tsx").write_text("""
        import {useState} from "react";
        function Field({commit}) {
            return <input onChange={event => commit(event.currentTarget.valueAsNumber)}/>;
        }
        export function Form() {
            const [,write] = useState(0);
            return <Field commit={write}/>;
        }
    """)
    out = subprocess.run([cli, "verify", "--root", root, "--application", "--react-events"],
                         capture_output=True, timeout=90)
    report = json.loads(out.stdout)
    combined.validate(report)
    hook, = [c for c in report["project"]["modules"]["entry.js"]["checks"] if c["kind"] == "hook_state"]
    if out.returncode != 2 or hook["status"] != "MODEL_CHECKED":
        raise RuntimeError(report)
    report["policy"]["react_events"] = False
    if combined.is_valid(report):
        raise RuntimeError("event evidence accepted after deleting its assumption")
    report["policy"]["react_events"] = True
    write, = hook["state"]["transitions"][0]["dispatch"]
    write["event"]["field"] = "value"
    if combined.is_valid(report):
        raise RuntimeError("string event accepted as a numeric update")
    write["event"]["field"] = "valueAsNumber"
    del write["via"][0]["provider"]
    if combined.is_valid(report):
        raise RuntimeError("callback hop accepted without a provider")

with tempfile.TemporaryDirectory() as temp:
    root = Path(temp)
    subprocess.run(["git", "init", "-q", root], check=True)
    (root / "package.json").write_text('{"dependencies":{"react":"19.3.1"}}')
    values = ["-0", "0/0", "1/0", "1<<33", "+'x'", "false", "!0", "1==='1'",
              "typeof 0", "'x'+1", "null", "void 0"]
    cases = [(initial, value) for initial in ("false", "0", "''") for value in values]
    helper = "function assign(send, value){send(value)}"
    functions = [
        f"function f{i}(){{const [,set]=useState({initial});assign(set,{value})}}"
        for i, (initial, value) in enumerate(cases)
    ]
    (root / "calls.ts").write_text("import {useState} from 'react';\n" + helper + "\n" + "\n".join(functions))
    program = [helper, "const kinds=[];function kind(x){return x===null?'null':typeof x}"]
    program.extend(f"assign(x=>kinds.push([kind({initial}),kind(x)]),{value});" for initial, value in cases)
    program.append("console.log(JSON.stringify(kinds));")
    oracle = subprocess.run(["node", "-e", "\n".join(program)], check=True, capture_output=True, timeout=10)
    out = subprocess.run([cli, "verify", "--root", root, "--application"], capture_output=True, timeout=90)
    report = json.loads(out.stdout)
    combined.validate(report)
    checks = sorted((c for c in report["project"]["modules"]["calls.js"]["checks"]
                     if c["kind"] == "hook_state"), key=lambda c: c["span"])
    if out.returncode != 1:
        raise RuntimeError("expected mixed callback results")
    for check, (initial, output), case in zip(checks, json.loads(oracle.stdout), cases, strict=True):
        transition, = check["state"]["transitions"]
        write, = transition["dispatch"]
        status = "MODEL_CHECKED" if initial == output else "VIOLATED"
        if check["status"] != status or write["output"] != output or transition["output"] != output:
            raise RuntimeError((case, check, initial, output))
    write["argument"]["input"] = {"prop": "value"}
    if combined.is_valid(report):
        raise RuntimeError("callback prop accepted without the event policy")

with tempfile.TemporaryDirectory() as temp:
    root = Path(temp)
    subprocess.run(["git", "init", "-q", root], check=True)
    (root / "package.json").write_text('{"dependencies":{"react":"19.3.1"}}')
    payloads = ["-0", "NaN", "Infinity", "false", "'x'", "[1,2]", "({x:1})", "void 0", "null"]
    cases = [(op, start, value) for op in ("map", "find") for start in ("0", "[]", "{}", "null", "undefined")
             for value in payloads]
    helpers = """
        function map(send, rows){rows.map(row=>send(row.x))}
        function find(send, rows){const row=rows.find(r=>r.ok);if(row)send(row.x)}
    """
    functions = []
    program = [helpers, "const results=[];",
               "function kind(v){return v===null?'null':Array.isArray(v)?'array':typeof v==='object'?'record':typeof v}"]
    for i, (op, start, value) in enumerate(cases):
        call = f"{op}(send,[{{x:{value},ok:false}},{{x:{value},ok:true}}])"
        functions.append(f"function f{i}(){{const [,send]=useState({start});{call}}}")
        program.append(f"{{const writes=[];function send(val){{writes.push(kind(val))}};{call};results.push([kind({start}),writes])}}")
    program.append("console.log(JSON.stringify(results))")
    oracle = subprocess.run(["node", "-e", "\n".join(program)], check=True, capture_output=True, timeout=10)
    (root / "rows.ts").write_text("import {useState} from 'react';\n" + helpers + "\n".join(functions))
    out = subprocess.run([cli, "verify", "--root", root, "--application"], capture_output=True, timeout=90)
    report = json.loads(out.stdout)
    combined.validate(report)
    checks = sorted((c for c in report["project"]["modules"]["rows.js"]["checks"]
                     if c["kind"] == "hook_state"), key=lambda c: c["span"])
    if out.returncode != 1 or report["semantic_model"] != "compiled-application-contracts-v57":
        raise RuntimeError("expected mixed selection results under the current state model")
    for check, (start, writes), case in zip(checks, json.loads(oracle.stdout), cases, strict=True):
        transition, = check["state"]["transitions"]
        write, = transition["dispatch"]
        if not writes or set(writes) != {write["output"]} or write["selection"]["operation"] != case[0]:
            raise RuntimeError((case, writes, write))
        if start in ("null", "undefined"):
            status = "UNSUPPORTED" if writes[0] == start else "VIOLATED" if writes[0] in ("null", "undefined") else "MODEL_CHECKED"
        else:
            status = "MODEL_CHECKED" if start == writes[0] else "VIOLATED"
        if check["status"] != status:
            raise RuntimeError((case, check, status))
    report["semantic_model"] = "compiled-application-contracts-v2"
    if combined.is_valid(report):
        raise RuntimeError("current state evidence accepted under v2")
    report["semantic_model"] = "compiled-application-contracts-v57"
    write["selection"]["length"] = 65
    if combined.is_valid(report):
        raise RuntimeError("oversized selection accepted")

with tempfile.TemporaryDirectory() as temp:
    root = Path(temp)
    subprocess.run(["git", "init", "-q", root], check=True)
    (root / "package.json").write_text('{"dependencies":{"react":"19.3.1"}}')
    choices = ["NaN", "-0", "Infinity", "false", "'a'", "[1]", "({x:1})", "1n", "null", "void 0",
               "Math.max(-0, 0)", "Array.from('x')", "Object.fromEntries([])", "String(3).trim()",
               "(-1n << 3n)", "Number.isSafeInteger(0.5)", "BigInt.asUintN(2, -1n)"]
    cases = [(seed, expr) for seed in ("0", "false", "'s'", "1n", "[]", "{}") for expr in choices]
    helpers = """
        function forward(value){return value}
        function choose(value, flag){
            if (flag) return forward(value);
            const result = forward(value);
            return result;
        }
    """
    (root / "helpers.ts").write_text(helpers + "\nexport {choose};")
    functions = ["import {choose} from './helpers'; import {useState} from 'react';"]
    oracle = [helpers, "const cases=[];",
              "function kind(v){return v===null?'null':Array.isArray(v)?'array':typeof v==='object'?'record':typeof v}"]
    for i, (seed, expr) in enumerate(cases):
        functions.append(f"function run{i}(flag){{const [,set]=useState({seed});set(choose({expr},flag))}}")
        oracle.append(f"cases.push([kind({seed}),kind(choose({expr},true)),kind(choose({expr},false))])")
    (root / "entry.ts").write_text("\n".join(functions))
    oracle.append("console.log(JSON.stringify(cases))")
    observed = subprocess.run(["node", "-e", "\n".join(oracle)], capture_output=True, check=True, timeout=10)
    out = subprocess.run([cli, "verify", "--root", root, "--application", "--standard-globals"],
                         capture_output=True, timeout=90)
    report = json.loads(out.stdout)
    combined.validate(report)
    checks = sorted((c for c in report["project"]["modules"]["entry.js"]["checks"]
                     if c["kind"] == "hook_state"), key=lambda c: c["span"])
    for c, case, (initial, yes, no) in zip(checks, cases, json.loads(observed.stdout), strict=True):
        status = "MODEL_CHECKED" if yes == initial else "VIOLATED"
        transition, = c["state"]["transitions"]
        if yes != no or transition["output"] != yes or c["status"] != status:
            raise RuntimeError((case, c, initial, yes, no))
    report["policy"]["standard_globals"] = False
    if combined.is_valid(report):
        raise RuntimeError("global evidence accepted without its policy")
    report["policy"]["standard_globals"] = True
    del checks[0]["state"]["sources"][0]["span"]
    if combined.is_valid(report):
        raise RuntimeError("missing value origin accepted")

with tempfile.TemporaryDirectory() as temp:
    root = Path(temp)
    subprocess.run(["git", "init", "-q", root], check=True)
    (root / "package.json").write_text('{"dependencies":{"react":"19.3.1"}}')
    (root / "identity.ts").write_text("export function id(x){return x}")
    (root / "boot.ts").write_text("import {id} from './identity'; export const labels=id(new Set(['ok']));")
    functions = ["import {useState} from 'react';",
                 "function Wrapper(props){return <div {...props}/>};const view=<Wrapper title='x'/>;"]
    oracle = ["const results=[]; function tag(v){return v===null?'null':Array.isArray(v)?'array':typeof v}"]
    for i, expr in enumerate(["0", "NaN", "-0", "1n", "'x'", "false", "null", "void 0", "[]",
                              "[1].map(x=>x)", "['x'].join()", "Math.PI", "String(1).padStart(4)"]):
        body = f"const box={{data:{expr}}};const other=box;const {{data:x}}=other;const list=[x];"
        functions.append(f"function f{i}(){{{body}const [,send]=useState(0);send(list[0])}}")
        oracle.append(f"{{{body}results.push(tag(list[0]))}}")
    functions.append("function timer(){const [,send]=useState(0);send(window.setTimeout(handler))}")
    oracle.append("console.log(JSON.stringify(results))")
    expected = json.loads(subprocess.run(["node", "-e", "\n".join(oracle)], check=True, capture_output=True, timeout=10).stdout)
    (root / "consumer.tsx").write_text("\n".join(functions))
    command = [cli, "verify", "--root", root, "--application", "--standard-globals",
               "--standard-collections", "--browser-globals", "--closed-jsx", "--require-initialization"]
    out = subprocess.run(command, capture_output=True, timeout=90)
    report = json.loads(out.stdout)
    combined.validate(report)
    modules = report["project"]["modules"]
    sites = modules["consumer.js"]["checks"]
    hooks = sorted((c for c in sites if c["kind"] == "hook_state"), key=lambda c: c["span"])
    actual = [c["state"]["transitions"][0]["output"] for c in hooks]
    if actual != expected + ["number"] or out.returncode != 1:
        raise RuntimeError((actual, expected))
    for flag in ["standard_globals", "browser_globals", "standard_collections", "closed_jsx"]:
        report["policy"][flag] = False
        if combined.is_valid(report):
            raise RuntimeError(f"accepted evidence with {flag} off")
        report["policy"][flag] = True
    startup = modules["boot.js"]["initialization"]
    if startup["closure"] != "MODEL_CHECKED" or not startup["identities"]:
        raise RuntimeError(startup)
    del startup["order"]
    if combined.is_valid(report):
        raise RuntimeError("accepted closure without a topological rank")

prelude = (core / "proofs/ApplicationSafety.lean").read_text()
for statement in [
    "example : checked Cell.valid [⟨3,0,3,[3,4]⟩] = true := by decide",
    "example : checked Cell.valid [⟨3,1,2,[]⟩] = true := by decide",
    "example : checked descends [(1,0),(0,1)] = true := by decide",
]:
    output = subprocess.run(["lean", "--stdin"], input=prelude + "\nopen ParityApplication\n" + statement,
                            text=True, capture_output=True, timeout=30)
    if output.returncode == 0 or "decide" not in output.stdout:
        raise RuntimeError((statement, output.stdout, output.stderr))

with tempfile.TemporaryDirectory() as temp:
    root = Path(temp)
    subprocess.run(["git", "init", "-q", root], check=True)
    (root / "package.json").write_text('{"dependencies":{"react":"19.3.1","next":"16.5.0"}}')
    (root / "panel.tsx").write_text("export default function Panel(){return <span/>}")
    (root / "lazy.ts").write_text("import dynamic from 'next/dynamic';export const P=dynamic(()=>import('./panel'))")
    (root / "data.ts").write_text("export const entries=['a','b'];")
    helpers = """
        function keys(o){return Object.keys(o).filter(k=>o[k])}
        function pick(send,items){const hit=items.find(item=>item.match);if(hit)send(hit.value)}
        function guarded(x){if(typeof x!=='number')throw 1;return x}
        async function later(flag){try{if(flag)throw 1;return 'ok'}catch(e){return 'fallback'}}
    """
    forms = ["[0,-0,NaN]", "['first','second']", "[true,false]", "[1n,2n]", "entries", "keys({a:1,b:2})"]
    functions = ["import {useState} from 'react';import {entries} from './data';", helpers]
    program = [helpers, "const entries=['a','b'];const results=[];"]
    for i, (source, field) in enumerate((s, f) for s in forms for f in ["v", "i", "typeof v"]):
        expr = f"{source}.map((v,i)=>({{value:{field},match:i===1}}))"
        functions.append(f"function f{i}(){{const [,set]=useState(0);pick(set,{expr})}}")
        program.append(f"pick(value=>results.push(typeof value),{expr})")
    functions.append("function final(x){const [,set]=useState(0);set(guarded(x));const [,b]=useState('');async function run(){b(await later(x))}}")
    program.append("results.push(typeof guarded(1));later(true).then(v=>console.log(JSON.stringify([...results,typeof v])))")
    (root / "calls.ts").write_text("\n".join(functions))
    command = [cli, "verify", "--root", root, "--application", "--standard-globals", "--standard-collections",
               "--closed-collections", "--framework-startup", "--deferred-loaders", "--require-initialization"]
    out = subprocess.run(command, capture_output=True, timeout=90)
    report = json.loads(out.stdout)
    combined.validate(report)
    modules = report["project"]["modules"]
    hooks = sorted((c for c in modules["calls.js"]["checks"] if c["kind"] == "hook_state"), key=lambda c: c["span"])
    outputs = [c["state"]["transitions"][0]["output"] for c in hooks]
    for engine in ("node", "bun"):
        actual = json.loads(subprocess.run([engine, "-e", "\n".join(program)], capture_output=True, timeout=10, check=True).stdout)
        if actual != outputs or out.returncode != 1:
            raise RuntimeError((engine, actual, outputs))
    if modules["lazy.js"]["initialization"]["closure"] != "MODEL_CHECKED":
        raise RuntimeError("missing deferred registration")
    for flag in ("standard_globals", "standard_collections", "closed_collections", "framework_startup", "deferred_loaders"):
        report["policy"][flag] = False
        if combined.is_valid(report):
            raise RuntimeError(f"unlicensed mapping or host evidence for {flag}")
        report["policy"][flag] = True
    report["semantic_model"] = "compiled-application-contracts-v5"
    if combined.is_valid(report):
        raise RuntimeError("accepted new evidence under an old model")


with tempfile.TemporaryDirectory() as temp:
    root = Path(temp)
    subprocess.run(["git", "init", "-q", root], check=True)
    (root / "package.json").write_text('{"dependencies":{"react":"19.3.1","next":"16.5.0"}}')
    (root / "view.tsx").write_text("""import {useState} from "react";
        export function View({seed}) {const [,write]=useState("");write(seed);return null;}""")
    (root / "page.tsx").write_text("""import dynamic from "next/dynamic";
        const Lazy=dynamic(async function load(){const mod=await import('./view');return mod.View;});
        export function Page(){return <Lazy seed="value"/>;}""")
    args = [cli, "verify", "--root", root, "--application", "--standard-globals", "--standard-collections",
            "--closed-jsx", "--closed-collections", "--immutable-data"]
    report = json.loads(subprocess.run(args, capture_output=True, timeout=90).stdout)
    combined.validate(report)
    hook, = (c for c in report["project"]["modules"]["view.js"]["checks"] if c["kind"] == "hook_state")
    if hook["status"] != "MODEL_CHECKED" or not any(s["rule"] == "immutable_data" for s in hook["state"]["sources"]):
        raise RuntimeError("missing immutable data evidence")
    for flag in ("standard_globals", "standard_collections", "closed_jsx", "closed_collections", "immutable_data"):
        report["policy"][flag] = False
        if combined.is_valid(report):
            raise RuntimeError(f"accepted lazy caller evidence without {flag}")
        report["policy"][flag] = True
    report["semantic_model"] = "compiled-application-contracts-v17"
    del report["policy"]["immutable_data"]
    if combined.is_valid(report):
        raise RuntimeError("accepted lazy caller evidence before its introduction")


with tempfile.TemporaryDirectory() as temp:
    root = Path(temp)
    subprocess.run(["git", "init", "-q", root], check=True)
    for name, contents in {
        "first": "throw 0", "second": "import 'external'",
        "a": "import './first'", "b": "import './first'",
        "diamond": "import './a'; import './b'",
        "both": "import './b'; import './second'",
        "cycle": "import './cycle'; import './first'",
        "child": "import './cycle'",
        "lazy": "export const f=()=>import('./first')",
    }.items():
        (root / f"{name}.ts").write_text(contents)
    result = subprocess.run([cli, "verify", "--root", root, "--application", "--require-initialization"],
                            capture_output=True, timeout=30)
    if result.returncode != 2:
        raise RuntimeError(result.stdout[:300])
    path = root / "report.json"
    path.write_bytes(result.stdout)
    analysis = json.loads(subprocess.check_output(
        ["python3", directory / "benchmarks/startup.py", path], timeout=30))
    if ([(r["module"], r["only_blocker_for"]) for r in analysis["blockers"]]
            != [("first.js", 4), ("second.js", 1)]
            or analysis["multiple_blockers"] != 1
            or analysis["cycles_or_dependents"] != ["child.js", "cycle.js"]):
        raise RuntimeError(analysis)


with tempfile.TemporaryDirectory() as temp:
    root = Path(temp)
    app = root / "site"
    package = root / "lib"
    package.mkdir()
    subprocess.run(["git", "init", "-q", app], check=True)
    (app / "package.json").write_text('{"name":"site","dependencies":{"sample":"^1.2.3"}}')
    (app / "main.ts").write_text("import {make} from 'sample';export const x=make(()=>bad());")
    manifest = {"name":"sample", "version":"1.2.3",
                "exports":{".":{"import":{"default":"./entry.mjs"},"require":"./entry.cjs"}}}
    (package / "package.json").write_text(json.dumps(manifest))
    source = """
const alloc=(limit,x)=>{let a=[];for(let i=0;i<limit;i++)a.push(x);return a};
const create=f=>{const g=()=>f();g.read=()=>f;return g};
export const make=x=>{
    const flags=new Int32Array(8).fill(-1), values=alloc(6,x);
    const store=new Map([[x,flags]]), wrap=create(()=>x());
    const read=wrap.read;
    return ()=>[flags[7], values.length, store.size, typeof read()];
};
"""
    entry = package / "entry.mjs"
    command = [cli,"verify","--root",app,"--application","--dependency",package,
               "--standard-globals","--standard-collections","--require-initialization"]
    for eager in [False, True]:
        program = source.replace("return ()=>[", "x();return ()=>[") if eager else source
        entry.write_text(program)
        run = subprocess.run(command, capture_output=True, timeout=60)
        report = json.loads(run.stdout)
        combined.validate(report)
        dep = report["project"]["dependencies"]["modules"]["sample"]
        init = report["project"]["modules"]["main.js"]["initialization"]
        if (run.returncode != 2 or dep["startup"] != "MODEL_CHECKED"
                or ("make" in dep["factories"]) == eager
                or (init["closure"] == "MODEL_CHECKED") == eager):
            raise RuntimeError((dep, init))
        oracle = program + "let n=0;const f=make(()=>++n);console.log(JSON.stringify([n,...f()]));"
        for engine in ("node", "bun"):
            out = subprocess.check_output([engine, "--input-type=module", "-e", oracle], timeout=15)
            if json.loads(out) != [int(eager), -1, 6, 1, "function"]:
                raise RuntimeError((engine,out))
        for flag in ("dependency_startup","standard_globals","standard_collections"):
            report["policy"][flag] = False
            if combined.is_valid(report):
                raise RuntimeError(f"accepted dependency evidence with {flag} off")
            report["policy"][flag] = True
        report["semantic_model"] = "compiled-application-contracts-v6"
        if combined.is_valid(report):
            raise RuntimeError("accepted dependency evidence under v6")
    for bad in ["1.2.4", "0.0.1", "1.2.3-rc"]:
        (package / "package.json").write_text(json.dumps(dict(manifest,version=bad)))
        result = subprocess.run(command, capture_output=True, timeout=60)
        if result.returncode != 2 or "project" in json.loads(result.stdout):
            raise RuntimeError("unverified dependency release")


with tempfile.TemporaryDirectory() as temp:
    root = Path(temp)
    app = root / "site"
    subprocess.run(["git", "init", "-q", app], check=True)
    (app / "package.json").write_text('{"dependencies":{"react":"19.3.1"}}')
    resolver = "require('node:module').createRequire(require.resolve('@testing-library/react'))"
    react = Path(subprocess.check_output(
        ["node", "-p", resolver + ".resolve('react/package.json')"],
        cwd=directory.parents[1], text=True, timeout=15).strip()).parent
    oracle = """
let calls=0;
const f=React.cache(()=>++calls);
const m=React.memo(f), ref=React.forwardRef(f);
console.log(JSON.stringify([calls,typeof f,m.type===f,ref.render===f,typeof React.createContext]));
"""
    for conditions, context in [([], "function"), (["--conditions=react-server"], "undefined")]:
        out = subprocess.check_output(
            ["node", *conditions, "-e", f"const React={resolver}('react');" + oracle],
            env=dict(os.environ, NODE_ENV="production"), cwd=directory.parents[1], timeout=15)
        if json.loads(out) != [0, "function", True, True, context]:
            raise RuntimeError(out)
    context_call = "import {createContext} from 'react';export const ctx=createContext(null)"
    for name, body in {
        "cache": "import {cache as wrap} from 'react';export const f=wrap(()=>bad())",
        "client": "'use client';" + context_call,
        "shared": context_call,
        "mixed": "'use client';'use server';" + context_call,
        "nested": "import {memo,forwardRef} from 'react';export const x=memo(forwardRef(()=>bad()))",
        "eager": "import {cache} from 'react';export const x=cache(bad())",
        "other": "import {cache} from 'other';export const f=cache(()=>1)",
        "local": "function cache(f){f();return f}export const x=cache(()=>bad())",
    }.items():
        (app / f"{name}.ts").write_text(body)
    base = [cli, "verify", "--root", app, "--application"]
    host = ["--framework-startup", "--require-initialization"]
    for enabled in (False, True):
        run = subprocess.run([*base, *(['--react-runtime', react] if enabled else []), *host],
                             capture_output=True, timeout=60)
        report = json.loads(run.stdout)
        combined.validate(report)
        mods = report["project"]["modules"]
        closed = {k for k, v in mods.items() if v["initialization"]["closure"] == "MODEL_CHECKED"}
        if run.returncode != 2 or closed != ({"cache.js", "client.js", "nested.js"} if enabled else set()):
            raise RuntimeError((run.returncode, closed))
    row = mods["client.js"]["initialization"]["registrations"][0]
    if row[1:] != ["createContext", "client"]:
        raise RuntimeError(row)
    for scope, key, invalid in [(report, "semantic_model", "compiled-application-contracts-v7"),
                                (report["policy"], "framework_startup", False),
                                (report["project"], "react_runtime", None),
                                (row, 2, "both")]:
        original = scope[key]
        scope[key] = invalid
        if combined.is_valid(report):
            raise RuntimeError(f"unbound runtime assumption {key}")
        scope[key] = original
    copy = root / "runtime"
    files = ["package.json", "index.js", "react.react-server.js",
             "cjs/react.production.js", "cjs/react.react-server.production.js"]
    (copy / "cjs").mkdir(parents=True)
    for name in files:
        (copy / name).write_bytes((react / name).read_bytes())
    for name in [None, *files]:
        if name:
            (copy / name).write_bytes((react / name).read_bytes() + b" ")
        run = subprocess.run([*base, "--react-runtime", copy, *(host if name else [])],
                             capture_output=True, timeout=60)
        if run.returncode != 2 or "project" in json.loads(run.stdout):
            raise RuntimeError(f"accepted unverified runtime {name}")
        if name:
            (copy / name).write_bytes((react / name).read_bytes())
        else:
            combined.validate(json.loads(run.stdout))


with tempfile.TemporaryDirectory() as temp:
    root = Path(temp)
    app = root / "app"
    subprocess.run(["git", "init", "-q", app], check=True)
    (app / "package.json").write_text('{"dependencies":{"react":"19.3.1"}}')
    source = app / "state.tsx"
    source.write_text("""
        import {useState} from 'react';
        export function F(x:number) {
            const [,send]=useState(null); send(x);send(null);
            let n=0; n+=x; n=1;
        }
        export function C({value}) {const [,send]=useState(0);send(value)}
        export const view=<C value={1}/>;
    """)
    command = [cli, "verify", "--root", app, "--application", "--closed-jsx"]
    path = root / "observations.json"
    schema = json.loads((directory / "state-trace.schema.json").read_text())
    Draft202012Validator.check_schema(schema)
    traces = Draft202012Validator(schema)

    def observations(data=None):
        args = command.copy()
        if data is not None:
            path.write_text(json.dumps(data))
            args.extend(["--state-trace", path])
        p = subprocess.run(args, timeout=30, capture_output=True)
        r = json.loads(p.stdout)
        combined.validate(r)
        if p.returncode != 2 or r["status"] == "MODEL_CHECKED":
            raise RuntimeError("trace upgraded the static verdict")
        return r

    report = observations()
    rows = sorted((q for q in report["project"]["modules"]["state.js"]["checks"]
                   if "state" in q), key=lambda q:q["span"])
    if len(rows)!=3 or report["coverage"]["transitions"]["total"]!=5:
        raise RuntimeError(rows)
    for obj, key, invalid in [(report,"semantic_model","compiled-application-contracts-v8"),
                              (report["policy"],"closed_jsx",False),
                              (rows[0]["state"]["transitions"][0],"status","PRESERVES")]:
        saved=obj[key]
        obj[key]=invalid
        if combined.is_valid(report):
            raise RuntimeError(f"invalid transition evidence accepted for {key}")
        obj[key]=saved

    def run_trace(row,initial,kinds):
        return dict(module="state.js", site=row["span"], initial=initial,
                    writes=[dict(span=row["state"]["transitions"][i]["span"],output=kind)
                            for i,kind in kinds])

    template=dict(binding=report["state_binding"],runs=[
        run_trace(rows[0],"null",[(0,"string"),(1,"null"),(0,"string")]),
        run_trace(rows[1],"number",[(0,"number"),(1,"number")])])
    traces.validate(template)
    checked = observations(template)
    if (checked["state_trace"]["status"]!="TESTED_ONLY" or checked["state_trace"]["writes"]!=5
            or checked["state_trace"]["distinct_writes"]!=4 or checked["project"]!=report["project"]
            or checked["coverage"]!=report["coverage"] or checked["status"]!=report["status"]):
        raise RuntimeError(checked["state_trace"])
    for engine in ("node", "bun"):
        harness = """
            const observed = [];
            for (const x of [0, -0, NaN, Infinity, false, null, undefined, "a", ""]) {
                let n = 0;
                n += x;
                const first = typeof n;
                n = 1;
                observed.push([first, typeof n]);
            }
            console.log(JSON.stringify(observed));
        """
        runtime = subprocess.run([engine, "-e", harness], check=True, timeout=10, capture_output=True)
        samples = json.loads(runtime.stdout)
        observed = dict(binding=report["state_binding"], runs=[
            run_trace(rows[1], "number", list(enumerate(pair))) for pair in samples])
        replay = observations(observed)["state_trace"]
        if (replay["status"], replay["violations"], replay["conflicts"], replay["writes"]) != ("VIOLATED", 2, 0, 18):
            raise RuntimeError((engine, replay))

    changed = dict(template, runs=[template["runs"][0], run_trace(rows[0], "null", [(0, "number")])])
    replay = observations(changed)["state_trace"]
    if replay["status"] != "VIOLATED" or replay["first_failure"]["run"] != 1:
        raise RuntimeError(replay)

    for index, kind, expected in [(0,"boolean","VIOLATED"),(1,"string","INCONCLUSIVE")]:
        changed=json.loads(json.dumps(template))
        changed["runs"][index]["writes"][-1]["output"]=kind
        trace=observations(changed)["state_trace"]
        if trace["status"]!=expected or trace["first_failure"]["run"]!=index:
            raise RuntimeError(trace)
    for change in [
        dict(binding="0"*64), dict(runs=[]), dict(approved=True),
        dict(runs=[run_trace(rows[1],"number",[(0,"unknown")])]),
        dict(runs=[run_trace(rows[1],"number",[])]),
        dict(runs=[dict(template["runs"][0],site=rows[1]["span"],initial="number")]),
    ]:
        if "state_trace" in observations(dict(template,**change)):
            raise RuntimeError(change)
    source.write_text(source.read_text()+"\n")
    if "state_trace" in observations(template):
        raise RuntimeError("stale observations accepted")

with tempfile.TemporaryDirectory() as temp:
    app = Path(temp) / "app"
    subprocess.run(["git", "init", "-q", app], check=True)
    (app / "package.json").write_text('{"dependencies":{"react":"19.3.1"}}')
    (app / "state.tsx").write_text("""
        import {useState} from 'react';
        function deliver(cb){cb(1)}
        function Field({onDone}){return <input onChange={e=>onDone(e.currentTarget.valueAsNumber)}/>}
        const choices=['a','b'];
        function options(){return choices.filter(v=>v==='a').map(v=>({id:v}))}
        function pick(cb,rows){rows.map(row=>cb(row.id))}
        export function Page(){
            const [,a]=useState(0);deliver(x=>a(x));
            const [,b]=useState(0);
            const [,c]=useState('');for(const x of choices)c(x);
            const [,d]=useState('');pick(d,options());
            return <Field onDone={x=>b(x)}/>
        }
    """)
    p = subprocess.run([cli, "verify", "--root", app, "--application", "--react-events",
                        "--standard-collections", "--closed-collections"], timeout=30, capture_output=True)
    r = json.loads(p.stdout)
    combined.validate(r)
    hooks = sorted((q for q in r["project"]["modules"]["state.js"]["checks"]
                    if q["kind"] == "hook_state"), key=lambda q:q["span"])
    if len(hooks) != 4 or any(h["status"] != "MODEL_CHECKED" for h in hooks):
        raise RuntimeError(hooks)
    rules = {s["rule"] for h in hooks for s in h["state"].get("sources", [])}
    if not {"callback", "handler", "closed_element"} <= rules:
        raise RuntimeError(rules)
    selection = hooks[3]["state"]["transitions"][0]["dispatch"][0]["selection"]
    if "producer" not in selection or "filter" not in selection["mapping"]:
        raise RuntimeError(selection)
    for obj, key, invalid in [(r, "semantic_model", "compiled-application-contracts-v9"),
                              (r["policy"], "react_events", False),
                              (r["policy"], "closed_collections", False),
                              (selection, "length", 2)]:
        saved = obj.get(key)
        obj[key] = invalid
        if combined.is_valid(r):
            raise RuntimeError(f"invalid state source evidence accepted for {key}")
        if saved is None:
            del obj[key]
        else:
            obj[key] = saved

    (app / "state.tsx").write_text("""
        import {useState} from 'react';
        function Menu({rows,commit}){
            return <select onChange={e=>{
                const found=rows.find(row=>row.id===e.currentTarget.value);
                if(found)commit(found.id);
            }}/>;
        }
        export function Page({key}){
            const [,set]=useState('');
            return <Menu rows={[{id:key}]} commit={set}/>;
        }
    """)
    result = subprocess.run(p.args, capture_output=True, timeout=30)
    report = json.loads(result.stdout)
    combined.validate(report)
    hook, = (c for c in report["project"]["modules"]["state.js"]["checks"] if c["kind"] == "hook_state")
    matched = hook["state"]["transitions"][0]["dispatch"][0]
    evidence = matched["matched_row"]
    for obj, key, invalid in [(report, "semantic_model", "compiled-application-contracts-v12"),
                              (report["policy"], "closed_collections", False),
                              (report["policy"], "react_events", False),
                              (report["policy"], "standard_collections", False),
                              (evidence, "sources", []),
                              (evidence["predicate"], "field", ""),
                              (matched, "output", "number"),
                              (matched, "selection", selection)]:
        saved = obj.get(key)
        obj[key] = invalid
        if combined.is_valid(report):
            raise RuntimeError(f"invalid matched row evidence accepted for {key}")
        if saved is None:
            del obj[key]
        else:
            obj[key] = saved

    page = app / "state.tsx"
    page.write_text(page.read_text().replace("const [,set]=useState('');", """
        const [,set]=useState('');
        const [,other]=useState('');
        const rows=key.map(item=>({id:item}));
    """).replace("<Menu rows={[{id:key}]} commit={set}/>", """
        <><Menu rows={rows} commit={set}/><Menu rows={rows} commit={other}/></>
    """))
    result = subprocess.run([*p.args[:-2], "--standard-globals", *p.args[-2:], "--plan-state-guards"],
                            capture_output=True, timeout=30)
    report = json.loads(result.stdout)
    combined.validate(report)
    plan = report["state_guards"]["modules"]["state.js"]
    edit, = plan["edits"]
    if len(edit["shared"]) != 1 or len(plan["sites"]) != 2:
        raise RuntimeError(edit)
    hook = next(c for c in report["project"]["modules"]["state.js"]["checks"] if c["kind"] == "hook_state")
    dispatch = hook["state"]["transitions"][0]["dispatch"][0]
    if dispatch["array_input"] != edit["input"]:
        raise RuntimeError(dispatch)
    for obj, key, invalid in [(report, "semantic_model", "compiled-application-contracts-v13"),
                              (report["policy"], "standard_globals", False),
                              (edit, "shared", [[edit["site"]]]),
                              (edit, "suffix", "))"),
                              (dispatch, "output", "string")]:
        saved = obj[key]
        obj[key] = invalid
        if combined.is_valid(report):
            raise RuntimeError(f"invalid receiver evidence accepted for {key}")
        obj[key] = saved

with tempfile.TemporaryDirectory() as temp:
    app = Path(temp) / "app"
    subprocess.run(["git", "init", "-q", app], check=True)
    source = app / "total.ts"
    source.write_text("export function total(x){const icon='🔍';let n=0;n+=x;return n}")
    output = Path(temp) / "guards.lean"
    command = [cli, "verify", "--root", app, "--application"]

    def guard_report(*options):
        proc = subprocess.run([*command, *options], capture_output=True, timeout=40)
        result = json.loads(proc.stdout)
        combined.validate(result)
        if proc.returncode == 0 or result["status"] == "MODEL_CHECKED":
            raise RuntimeError("guard credited to original")
        return result

    plan = "--plan-state-guards"
    baseline = guard_report()
    generated = guard_report(plan, "--emit-lean", output)
    guards = generated["state_guards"]
    if guards["sites"] != 1 or generated["project"] != baseline["project"]:
        raise RuntimeError(guards)
    requirement = guards["modules"]["total.js"]["sites"][0]["requires"][0]
    if requirement["admitted"] != ["number", "boolean", "null", "undefined"]:
        raise RuntimeError(requirement)
    if "sourceUnderInputs" not in output.read_text() or "guardedPreservation" not in output.read_text():
        raise RuntimeError("missing candidate theorem")
    checked = guard_report(plan, "--check-lean", output)
    if not checked["proof_artifacts"] or checked["state_guards"] != guards:
        raise RuntimeError("guard replay failed")
    if guard_report("--check-lean", output)["proof_artifacts"]:
        raise RuntimeError("guarded proof reused without the plan")
    edit = guards["modules"]["total.js"]["edits"][0]
    for obj, key, invalid in [(generated, "semantic_model", "compiled-application-contracts-v10"),
                              (guards, "scope", "MODEL_CHECKED"), (edit, "kind", "object"),
                              (edit, "suffix", "unsafe"), (guards, "writes", -1),
                              (requirement, "admitted", ["number", "string"])]:
        old = obj[key]
        obj[key] = invalid
        if combined.is_valid(generated):
            raise RuntimeError(f"invalid candidate report accepted for {key}")
        obj[key] = old
    for engine in ("node", "bun"):
        test = """
        let reads = 0;
        const checked = x => PREFIX(++reads,x)SUFFIX;
        for (const n of [0,-0,NaN,Infinity,-Infinity,2**53]) {
          if (!Object.is(n,checked(n))) throw Error("changed number");
        }
        for (const x of ["0",0n,undefined,null,false,{},Symbol(),()=>1]) {
          let rejected = false;
          try { checked(x); } catch { rejected = true; }
          if (!rejected) throw Error("expected guard rejection");
        }
        if (reads !== 14) throw Error("wrong read count");
        for (const n of [NaN,Infinity,-0,0,Number.MAX_VALUE]) {
          for (const arg of [1,-0,true,false,null,undefined]) {
            if (typeof (n + arg) !== "number") throw Error("invalid addition precondition");
          }
          if (typeof (n + "1") === "number") throw Error("string counterexample missing");
        }
        """
        subprocess.run([engine, "-e", test.replace("PREFIX", edit["prefix"]).replace("SUFFIX", edit["suffix"])],
                       check=True, timeout=10)
    source.write_text(source.read_text().replace("n+=x", "n+=x.a"))
    if guard_report(plan, "--check-lean", output)["proof_artifacts"]:
        raise RuntimeError("guarded proof reused after input change")

with tempfile.TemporaryDirectory() as temp:
    app = Path(temp) / 'app'
    subprocess.run(["git", "init", "-q", app], check=True)
    (app / "package.json").write_text('{"dependencies":{"react":"19.3.1"}}')
    source = app / "entry.ts"
    source.write_text("""
        import {useState} from 'react';
        export function App(){
            const [,a]=useState(0),[,b]=useState(null),[,c]=useState([]),
                  [,d]=useState({}),[,e]=useState(new Set()),[,f]=useState(0n);
            b("seed");
            consume(a);
            return {b,c,d,e,f};
        }
    """)
    command = [cli, "verify", "--root", app, "--application", "--standard-globals"]
    proof = Path(temp) / "setters.lean"
    original = guard_report()
    generated = guard_report(plan, "--emit-lean", proof)
    if generated["project"] != original["project"] or generated["coverage"] != original["coverage"]:
        raise RuntimeError("candidate changed the original program")
    if "sourceUnderActions" not in proof.read_text() or "sourceUnderInputs" in proof.read_text():
        raise RuntimeError("wrong setter theorem")
    if not guard_report(plan, "--check-lean", proof)["proof_artifacts"]:
        raise RuntimeError("setter proof failed replay")
    module = generated["state_guards"]["modules"]["entry.js"]
    if len(module["sites"]) != 6 or len(module["edits"]) != 6:
        raise RuntimeError(module)
    for entry in module["sites"]:
        requirement, = entry["requires"]
        state = entry["candidate"]["state"]
        expected = [state["invariant"]] + ([state["initial_empty"]] if "initial_empty" in state else [])
        if requirement["admitted"] != expected or "result_of" not in requirement:
            raise RuntimeError(entry)
    first = module["edits"][0]
    for obj, key, value in [(generated, "semantic_model", "compiled-application-contracts-v11"),
                            (first, "mode", "input"), (first, "suffix", "unsafe"),
                            (requirement, "admitted", ["string", "number"])]:
        original_value = obj[key]
        obj[key] = value
        if combined.is_valid(generated):
            raise RuntimeError(f"invalid setter evidence accepted for {key}")
        obj[key] = original_value
    for edit, name in zip(module["edits"], "abcdef", strict=True):
        expression = edit["prefix"] + name + edit["suffix"]
        if name != "a":
            expression = "({" + expression + "})." + name
        program = """
        const initial = {number:0, string:"x", record:{x:1}, array:[1], set:new Set([1]), bigint:1n}[KIND];
        let state = initial;
        const NAME = action => {state = action(state)};
        const send = EXPR;
        let calls = 0;
        send(old => {calls++; if (old !== initial) throw Error("previous"); return old});
        if (calls !== 1 || typeof state !== typeof initial) throw Error("updater");
        if (typeof initial === "object" && (state === initial || state.constructor !== initial.constructor))
            throw Error("snapshot");
        if (KIND === "number") for (const value of [-0,NaN,Infinity,-Infinity]){
            send(value);
            if (!Object.is(value,state)) throw Error("numeric identity");
        }
        for (const value of [false,undefined,null,Symbol(),()=>false,()=>null,()=>()=>initial]){
            const before = state;
            let threw = false;
            try {send(value)} catch {threw = true}
            if (!threw || !Object.is(before,state)) throw Error("accepted invalid action");
        }
        """
        program = program.replace("NAME", name).replace("EXPR", expression).replace("KIND", json.dumps(edit["kind"]))
        for engine in ("node", "bun"):
            subprocess.run([engine, "-e", program], check=True, timeout=10)
    proof.write_text(proof.read_text().replace("sourceUnderActions", "weaker"))
    if guard_report(plan, "--check-lean", proof)["proof_artifacts"]:
        raise RuntimeError("tampered setter proof accepted")

with tempfile.TemporaryDirectory() as temp:
    app = Path(temp) / "app"
    package = Path(temp) / "package"
    subprocess.run(["git", "init", "-q", app], check=True)
    package.mkdir()
    (package / "package.json").write_text(json.dumps({
        "name": "controls", "version": "1.0.0", "exports": {"./menu": "./menu.mjs"}
    }))
    (package / "menu.mjs").write_text("export * as Menu from './parts.mjs'")
    (package / "parts.mjs").write_text("export function Button(props){}")
    (app / "package.json").write_text('{"dependencies":{"react":"19.3.1","controls":"1.0.0"}}')
    (app / "local.js").write_text("export const x = 1")
    (app / "index.tsx").write_text("""
        import {Menu} from "controls/menu";
        import {join} from "node:path";
        export function draw(x) {
            let a='', b=''; [a,b]=x;
            let bytes=new Uint8Array(); bytes=x;
            let file=new Blob(); file=x;
            let job=Promise.resolve(); job=x;
            let n; n=0; n+=x;
            const url=new URL("./local.js",import.meta.url);
            return <Menu.Button/>;
        }
    """)
    command = [cli, "verify", "--root", app, "--application", "--esm-interface", package, "menu",
               "--standard-globals", "--standard-collections", "--browser-globals", "--bundler-urls", "--node-builtins"]
    report = guard_report(plan)
    edits = report["state_guards"]["modules"]["index.js"]["edits"]
    if report["state_guards"]["sites"] != 6 or len(edits) != 5:
        raise RuntimeError(edits)
    leaf = report["project"]["interfaces"]["modules"]["controls/menu"]
    for obj, key, invalid in [(report["policy"], "node_builtins", False),
                              (report["policy"], "bundler_urls", False),
                              (report["policy"], "standard_collections", False),
                              (leaf, "manifest_sha256", "missing"),
                              (report, "semantic_model", "compiled-application-contracts-v14"),
                              (edits[0], "shared", []), (edits[1], "mode", "setter")]:
        saved = obj[key]
        obj[key] = invalid
        if combined.is_valid(report):
            raise RuntimeError(f"accepted invalid link or write evidence for {key}")
        obj[key] = saved
    probes = {
        "string": ("['a','b']", "[1,'b']"),
        "number": ("-0", "'0'"),
        "typed_array": ("new Int32Array(2)", "new DataView(new ArrayBuffer(4))"),
        "blob": ("new Blob()", "Object.create(Blob.prototype)"),
        "promise": ("Promise.resolve(1)", "Object.create(Promise.prototype)")
    }
    for edit in edits:
        valid, invalid = probes[edit["kind"]]
        source = edit["prefix"] + "input" + edit["suffix"]
        program = f"""
            const check=input=>{source};
            const x={valid}, y=check(x);
            if(Array.isArray(x) ? y[0]!=='a'||y[1]!=='b' : !Object.is(y,x))throw Error('identity');
            for(const value of [{invalid},null,undefined,{{}},()=>0]){{
                let failed=false;
                try{{check(value)}}catch{{failed=true}}
                if(!failed)throw Error('invalid value admitted');
            }}
        """
        for engine in ("node", "bun"):
            subprocess.run([engine, "-e", program], check=True, timeout=10)

with tempfile.TemporaryDirectory() as work:
    app = Path(work) / "app"
    package = Path(work) / "packages" / "sample"
    package.mkdir(parents=True)
    app.mkdir()
    subprocess.run(["git", "init", "-q", app], check=True)
    (app / "package.json").write_text('{"dependencies":{"sample":"1.0.0"}}')
    (app / "a.js").write_text("import {value} from 'sample';export const bad=unknown();")
    (package / "package.json").write_text('{"name":"sample","version":"1.0.0","type":"module"}')
    (package / "index.js").write_text("export const value=1;")
    (app / "info.mjs").write_text("import.meta.resolve('sample'); new URL('./note.txt', import.meta.url);")
    (app / "note.txt").write_text("asset")
    command = [cli, "verify", "--root", app, "--application", "--package-snapshot", package.parent,
               "--browser-globals", "--bundler-urls", "--node-builtins"]
    result = subprocess.run(command, capture_output=True, timeout=30)
    report = json.loads(result.stdout)
    combined.validate(report)
    project = report["project"]
    check_link = next(c for c in project["modules"]["a.js"]["checks"] if "link" in c)
    if result.returncode != 2 or check_link["link"]["bindings"] != {"value": "sample/index.js"}:
        raise RuntimeError(report)
    links = {c["link"]["rule"]: c for c in project["modules"]["info.mjs"]["checks"] if "link" in c}
    if set(links) != {"node_metadata", "asset_url", "asset_set"}:
        raise RuntimeError(links)
    index = check_link.pop("request")
    if combined.is_valid(report):
        raise RuntimeError("accepted an import without a request index")
    check_link["request"] = index
    for rule in ("asset_set", "node_metadata"):
        links[rule]["request"] = 0
        if combined.is_valid(report):
            raise RuntimeError("accepted a whole-module check with a request index")
        del links[rule]["request"]
    for obj, key, invalid in [(report, "semantic_model", "compiled-application-contracts-v57"),
                              (report["policy"], "package_snapshot", False),
                              (project["package_files"]["hashes"], "sample/index.js", "corrupted"),
                              (check_link, "link", None), (check_link, "status", "UNSUPPORTED"),
                              (check_link, "reason", "local_request"),
                              (check_link["link"], "rule", "node_metadata")]:
        saved = obj[key]
        obj[key] = invalid
        if combined.is_valid(report):
            raise RuntimeError(f"accepted invalid package evidence for {key}")
        obj[key] = saved

with tempfile.TemporaryDirectory() as work:
    app = Path(work) / "app"
    package = Path(work) / "node_modules" / "sample"
    (package / "private").mkdir(parents=True)
    app.mkdir()
    subprocess.run(["git", "init", "-q", app], check=True)
    (app / "package.json").write_text('{"dependencies":{"sample":"1.0.0"}}')
    (app / "main.js").write_text("""
        import {value} from 'sample';
        import 'sample/private.js';
        import 'sample/private/file.js';
        import 'sample/public.js';
    """)
    (package / "package.json").write_text(json.dumps({
        "name": "sample", "version": "1.0.0", "type": "module",
        "exports": {".": "./index.js", "./*": "./*", "./private*": None, "./public*": "./ok*"}
    }))
    for filename in ["private.js", "private/file.js", "ok.js"]:
        (package / filename).write_text("")
    (package / "index.js").write_text("export * from './a.js';export * from './b.js';")
    (package / "a.js").write_text("export {default as value} from './source.js';")
    (package / "b.js").write_text("export {x as value} from './source.js';")
    oracle = """
        const api = await import('sample');
        const visible = ['private.js', 'private/file.js', 'public.js'].map(key => {
            try { return import.meta.resolve('sample/' + key).endsWith('/ok.js'); }
            catch (err) {
                if (err.code !== 'ERR_PACKAGE_PATH_NOT_EXPORTED') throw err;
                return false;
            }
        });
        console.log(JSON.stringify([Object.hasOwn(api, 'value'), ...visible]));
    """
    for export in ("export default x;", "export {x as default};"):
        (package / "source.js").write_text("export let x=1;" + export + "x=2;")
        expected = json.loads(subprocess.check_output(
            ["node", "--input-type=module", "-e", oracle], cwd=work, timeout=10))
        result = subprocess.run([cli, "verify", "--root", app, "--application", "--package-snapshot", package.parent],
                                capture_output=True, timeout=30)
        report = json.loads(result.stdout)
        combined.validate(report)
        sites = report["project"]["modules"]["main.js"]["checks"]
        actual = [c["status"] == "MODEL_CHECKED" for c in sites if c["kind"] == "module"]
        if result.returncode != 2 or actual != expected:
            raise RuntimeError((actual, expected, report))


def compare_package_namespaces():
    from itertools import product

    paths = [
        "export {x as item} from './src.js';",
        "export {default as item} from './src.js';",
        "import {x} from './src.js'; export {x as item};",
        "import name from './src.js'; export {name as item};",
        "export * as item from './src.js';",
        "import * as obj from './src.js'; export {obj as item};",
        "export const item=0;",
        "export const other=2;",
        "export {x as item} from './alt.js';",
    ]
    origins = [
        "export let x=1; export default x; x=2;",
        "export let x=1; export {x as default}; x=2;",
        "export default function x(){} export {x};",
    ]
    with tempfile.TemporaryDirectory() as work:
        app = Path(work) / "app"
        deps = Path(work) / "node_modules"
        app.mkdir()
        subprocess.run(["git", "init", "-q", app], check=True)
        packages = {}
        lines = []
        for i, (left, right, source) in enumerate(product(paths, paths, origins)):
            name = f"case{i}"
            packages[name] = "1.0.0"
            folder = deps / name
            folder.mkdir(parents=True)
            (folder / "package.json").write_text(json.dumps({
                "name": name, "version": "1.0.0", "type": "module", "exports": "./index.js"
            }))
            (folder / "index.js").write_text("export * from './a.js';export * from './b.js';")
            (folder / "a.js").write_text(left)
            (folder / "b.js").write_text(right)
            (folder / "src.js").write_text(source)
            (folder / "alt.js").write_text("export const x=1;")
            lines.append(f"import {{item as n{i}}} from '{name}';")
        (app / "main.js").write_text("\n".join(lines))
        (app / "package.json").write_text(json.dumps({"dependencies": packages}))
        oracle = """
            const visible = {};
            for (let i=0; i<Number(process.argv[1]); i++) {
                const name = 'case' + i;
                visible[name] = Object.hasOwn(await import(name), 'item');
            }
            console.log(JSON.stringify(visible));
        """
        expected = json.loads(subprocess.check_output(
            ["node", "--input-type=module", "-e", oracle, str(len(packages))], cwd=work, timeout=30))
        result = subprocess.run([cli, "verify", "--root", app, "--application", "--package-snapshot", deps],
                                capture_output=True, timeout=60)
        report = json.loads(result.stdout)
        combined.validate(report)
        module = report["project"]["modules"]["main.js"]
        actual = {
            module["requests"][c["request"]]["specifier"]: c["status"] == "MODEL_CHECKED"
            for c in module["checks"] if c["kind"] == "module" and "request" in c
        }
        if result.returncode != 2 or expected != actual:
            raise RuntimeError((result.returncode, expected.items() ^ actual.items()))


compare_package_namespaces()

with tempfile.TemporaryDirectory() as temp:
    app = Path(temp) / "app"
    subprocess.run(["git", "init", "-q", app], check=True)
    (app / "tsconfig.json").write_text('{"compilerOptions":{"moduleResolution":"bundler","strict":true,"target":"ESNext"}}')
    (app / "entry.ts").write_text("""
        export function next(start:number, item: { amount:number, value:string }) {
            let amount = start;
            amount += item.amount;
            let label: string | null = null;
            label = item.value;
            let mixed: string | number | null = null;
            mixed = getValue();
            return [amount, label, mixed];
        }
    """)
    helper = directory / "src/app/emission/state-hints.mts"
    hints = Path(temp) / "hints.json"
    data = subprocess.check_output(["node", helper, app], timeout=30)
    hints.write_bytes(data)
    bindings = json.loads(data)["entry.ts"]["bindings"]
    if bindings != {"amount": "number", "label": "string"}:
        raise RuntimeError(bindings)
    output = Path(temp) / "proposals.lean"
    command = [cli, "verify", "--root", app, "--application"]
    baseline = guard_report()
    options = [plan, "--state-hints", hints]
    result = guard_report(*options, "--emit-lean", output)
    guards = result["state_guards"]
    if guards["sites"] != 2 or result["project"] != baseline["project"]:
        raise RuntimeError(guards)
    if "sourceUnderProposals" not in output.read_text() or result["proof_artifacts"][0]["axioms"]:
        raise RuntimeError("missing checked proposal theorem")
    if not guard_report(*options, "--check-lean", output)["proof_artifacts"]:
        raise RuntimeError("proposal replay failed")
    hints.write_bytes(data + b" ")
    if guard_report(*options, "--check-lean", output)["proof_artifacts"]:
        raise RuntimeError("changed input hints accepted")
    digest = guards.pop("hints_sha256")
    if combined.is_valid(result):
        raise RuntimeError("missing hint digest accepted")
    guards["hints_sha256"] = digest
    seed = next(e for e in guards["modules"]["entry.js"]["edits"] if e.get("mode") == "initializer")
    for engine in ("node", "bun"):
        program = """
        let reads=0;
        const start = value => PREFIX(++reads,value)SUFFIX;
        for(const value of [NaN,-0,Infinity]) {
            if(!Object.is(start(value),value))throw Error("changed initializer");
        }
        let rejected = false;
        try { start("2"); } catch { rejected = true; }
        if(!rejected || reads!==4)throw Error("unvalidated initializer");
        """
        subprocess.run([engine, "-e", program.replace("PREFIX", seed["prefix"]).replace("SUFFIX", seed["suffix"])],
                       check=True, timeout=10)

with tempfile.TemporaryDirectory() as temp:
    root = Path(temp)
    app = root / "app"
    subprocess.run(["git", "init", "-q", app], check=True)
    script = """
        async function open(buffer){return new DataView(buffer)}
        async function sample(flag, seed = 1) {
            let left = 1, right = 2;
            left = right;
            right = left;
            let optional = null;
            optional = flag ? seed : null;
            const view = await open(new ArrayBuffer(8));
            let wide = 0n;
            wide = view.getBigUint64(0, true);
            let resolver;
            new Promise(resolve => {resolver = resolve});
            return [left, right, optional, wide, resolver].map(x=>x === null ? "null" : typeof x)
        }
        export function probe(flag) {return sample(flag)}
    """
    (app / "producer.js").write_text(script)
    args = [cli, "verify", "--root", app, "--application", "--standard-globals", "--standard-collections"]
    def analyze_producers(*extra):
        result = subprocess.run([*args, *extra], timeout=45, capture_output=True)
        report = json.loads(result.stdout)
        combined.validate(report)
        return report

    report = analyze_producers()
    rows = sorted((c for c in report["project"]["modules"]["producer.js"]["checks"]
                   if "state" in c), key=lambda c:c["span"])
    if len(rows) != 5 or any(c["status"] != "MODEL_CHECKED" for c in rows):
        raise RuntimeError(rows)
    alternative = rows[2]["state"]["transitions"][0]
    if alternative["also_empty"] != "null" or alternative["output"] != "number":
        raise RuntimeError(alternative)
    alternative["also_empty"] = "undefined"
    if combined.is_valid(report):
        raise RuntimeError("accepted a foreign sentinel")
    alternative["also_empty"] = "null"
    harness = script.replace("export ", "") + """
        Promise.all([probe(true),probe(false)]).then(values=>console.log(JSON.stringify(values)))
    """
    for engine in ("node", "bun"):
        output = subprocess.run([engine, "-e", harness], check=True, timeout=10, capture_output=True)
        observed = json.loads(output.stdout)
        initial = ["number", "number", "null", "bigint", "undefined"]
        runs = [dict(module="producer.js", site=s["span"], initial=start,
                     writes=[dict(span=s["state"]["transitions"][0]["span"],output=kind)])
                for sample in observed for s,start,kind in zip(rows,initial,sample,strict=True)]
        trace = root / "producer.json"
        trace.write_text(json.dumps(dict(binding=report["state_binding"],runs=runs)))
        replay = analyze_producers("--state-trace",trace)["state_trace"]
        if (replay["status"], replay["conflicts"], replay["writes"]) != ("TESTED_ONLY", 0, 10):
            raise RuntimeError((engine,replay))

with tempfile.TemporaryDirectory() as temp:
    import hashlib
    root = Path(temp) / "src"
    subprocess.run(["git", "init", "-q", root], check=True)
    text = "export function put(x:number){let a=0;a=x;return a}"
    (root / "put.ts").write_text(text)
    digest = hashlib.sha256(text.encode()).hexdigest()
    manifest = Path(temp) / "inputs.json"
    proof = Path(temp) / "parameters.lean"
    command = [cli, "verify", "--root", root, "--application", "--assume-parameters", manifest]

    def analyze_inputs(entry, *args):
        manifest.write_text(json.dumps({"put.ts": entry}))
        return json.loads(subprocess.run([*command, *args], capture_output=True, timeout=90).stdout)

    valid = {"sha256": digest, "parameters": {"x": "number"}}
    report = analyze_inputs(valid, "--emit-lean", proof)
    combined.validate(report)
    if report["parameter_analysis"]["verified"] != 1 or "parameterPreservation" not in proof.read_text():
        raise RuntimeError("missing conditional preservation")
    if not analyze_inputs(valid, "--check-lean", proof)["proof_artifacts"]:
        raise RuntimeError("could not replay the bound parameter proof")
    changed = {"sha256": digest, "parameters": {"x": "string"}}
    if analyze_inputs(changed, "--check-lean", proof)["proof_artifacts"]:
        raise RuntimeError("accepted a proof under different input assumptions")
    for entry in ({"sha256": digest, "bindings": {"x": "number"}},
                  {"sha256": "0" * 64, "parameters": {"x": "number"}},
                  {"sha256": digest, "parameters": {"x": "any"}},
                  {"sha256": digest, "parameters": {"x": "string", "x[]": "number"}}):
        if "parameter_analysis" in analyze_inputs(entry):
            raise RuntimeError("accepted invalid parameter evidence")
    check = report["parameter_analysis"]["modules"]["put.js"][0]["check"]
    source = next(s for s in check["state"]["sources"] if s["rule"] == "parameter_domain")
    for obj, key in [(report["policy"], "parameter_domains"), (source, "domain"), (report, "parameter_analysis")]:
        removed = obj.pop(key)
        if combined.is_valid(report):
            raise RuntimeError(f"missing {key} accepted")
        obj[key] = removed
    report["project"]["modules"]["put.js"]["checks"].append(check)
    if combined.is_valid(report):
        raise RuntimeError("conditional evidence allowed in baseline")
    plan = "--plan-input-guards"
    proof = Path(temp) / "validated.lean"
    guarded = analyze_inputs(valid, plan, "--emit-lean", proof)
    combined.validate(guarded)
    if guarded["input_guards"]["verified"] != 1 or "inputGuardPreservation" not in proof.read_text():
        raise RuntimeError("missing guarded state proof")
    if not analyze_inputs(valid, plan, "--check-lean", proof)["proof_artifacts"]:
        raise RuntimeError("guarded state proof replay failed")
    if analyze_inputs(valid, "--check-lean", proof)["proof_artifacts"]:
        raise RuntimeError("guarded state proof reused on original")
    site = guarded["input_guards"]["modules"]["put.js"][0]["check"]
    for obj, key, invalid in [(guarded, "semantic_model", "compiled-application-contracts-v21"),
                              (guarded["input_guards"], "scope", "ORIGINAL"),
                              (site, "status", "UNSUPPORTED"),
                              (site["state"], "sources", [source])]:
        saved = obj[key]
        obj[key] = invalid
        if combined.is_valid(guarded):
            raise RuntimeError(f"invalid input guard evidence accepted for {key}")
        obj[key] = saved

    text = """export function put(x,row,items){
        "use strict";
        const marker='🕵';
        let a=0,b='',c=0;
        a=x;b=row.name;
        for(const value of items){c=value}
        return [marker,a,b,c]
    }"""
    (root / "put.ts").write_text(text)
    valid = {"sha256": hashlib.sha256(text.encode()).hexdigest(),
             "parameters": {"x":"number","row":"record","row.name":"string","items":"array","items[]":"number"}}
    command = [cli, "verify", "--root", root, "--application", "--standard-globals",
               "--standard-collections", "--assume-parameters", manifest]
    guarded = analyze_inputs(valid, plan)
    combined.validate(guarded)
    if guarded["input_guards"]["verified"] != 3 or guarded["coverage"]["sites"]["unresolved"] < 3:
        raise RuntimeError(guarded["input_guards"])
    options = dict(guarded["compiler"]["options"],rootDir="src")
    config = Path(temp) / "tsconfig.json"
    config.write_text(json.dumps({"compilerOptions":options,"files":["src/put.ts"]}))
    subprocess.run([directory.parents[1]/"node_modules/.bin/tsc", "-p", config], check=True, timeout=30)
    data = (Path(temp)/"out/put.js").read_bytes()
    edits = guarded["input_guards"]["edits"]["put.js"]
    if hashlib.sha256(data).hexdigest() != edits["original_sha256"]:
        raise RuntimeError("source digest mismatch")
    for change in reversed(edits["changes"]):
        start, end = change["span"]
        data = data[:start] + change["prefix"].encode() + data[start:end] + change["suffix"].encode() + data[end:]
    if hashlib.sha256(data).hexdigest() != edits["candidate_sha256"]:
        raise RuntimeError("candidate digest mismatch")
    harness = data.decode().replace("export function", "function") + """
        let reads=0;
        const row={get name(){ reads++; return reads===1?"Ada":false }};
        const [,a,b,c]=put(-0,row,[1,NaN]);
        if (!Object.is(a,-0) || b!=="Ada" || !Number.isNaN(c) || reads!==1) throw Error("lost value");
        for(const args of [[0,row,[]],["1",row,[]],[0,{name:"A"},[1,,3]],[0,{name:"B"},[false]]]){
          let rejected=false;
          try { put(...args) } catch(e) { rejected=String(e).startsWith("Parity expected") }
          if(!rejected) throw Error("bad input passed")
        }
        if(reads!==2) throw Error("getter repeated or evaluated out of order");
    """
    for engine in ("node", "bun"):
        subprocess.run([engine, "-e", harness], check=True, timeout=10)

with tempfile.TemporaryDirectory() as temp:
    app = Path(temp) / "app"
    subprocess.run(["git", "init", "-q", app], check=True)
    (app / "tsconfig.json").write_text('{"compilerOptions":{"moduleResolution":"bundler","strict":true,"target":"ESNext"}}')
    (app / "input.ts").write_text("""
        function show({title}){return title}
        export function visit(x, flag:boolean, n:number, s:string) {
            let value;
            if(flag) value=n; else value=4;
            let mixed;
            if(flag) mixed=s; else mixed=n;
            let index=flag?1:null;
            index=2;
            return [show(x), value, mixed, index];
        }
    """)
    generated = json.loads(subprocess.check_output(["node", helper, app], timeout=30))
    names = generated["input.ts"]["bindings"]
    if names.get("value") != "number" or "mixed" in names:
        raise RuntimeError(names)
    command = [cli, "verify", "--root", app, "--application"]
    options = ["--plan-state-guards", "--guard-destructuring"]
    proof = Path(temp) / "destructure.lean"
    result = guard_report(*options, "--emit-lean", proof)
    guards = result["state_guards"]
    if guards["arguments"] != 1 or guards["coverage"]["by_kind"]["call_pattern"]["verified"] != 1:
        raise RuntimeError(guards)
    if not guard_report(*options, "--check-lean", proof)["proof_artifacts"]:
        raise RuntimeError("candidate did not replay")
    if guard_report(options[0], "--check-lean", proof)["proof_artifacts"]:
        raise RuntimeError("bound a call edit to a different candidate")
    change, = (e for e in guards["modules"]["input.js"]["edits"] if e.get("mode") == "destructure")
    for runtime in ("node", "bun"):
        script = """
            let reads=0;
            const guard = v => PREFIX(++reads,v)SUFFIX;
            for(const value of [false,0,-0,NaN,0n,Symbol(),'',{},[]]){
                if(!Object.is(guard(value),value))throw Error('identity');
            }
            for(const value of [null,undefined]){
                let rejected=false;
                try {guard(value)} catch {rejected=true}
                if(!rejected)throw Error('missing guard');
            }
            if(reads!==11)throw Error('evaluation count');
        """
        subprocess.run([runtime, "-e", script.replace("PREFIX", change["prefix"]).replace("SUFFIX", change["suffix"])],
                       timeout=30, check=True)
    seed, = (c["state"] for c in result["project"]["modules"]["input.js"]["checks"]
             if c.get("state", {}).get("initial_payload"))
    for obj, key, invalid in [(result, "semantic_model", "compiled-application-contracts-v25"),
                               (guards, "coverage", {}), (guards, "arguments", -1),
                               (guards, "conflicts", {"input.js": [[1]]}), (change, "prefix", "((v)=>v)(("),
                               (seed, "initial_payload", False)]:
        old = obj[key]
        obj[key] = invalid
        if combined.is_valid(result):
            raise RuntimeError(f"accepted invalid {key}")
        obj[key] = old

with tempfile.TemporaryDirectory() as temp:
    root = Path(temp)
    subprocess.run(["git", "init", "-q", root], check=True)
    (root / "lib.ts").write_text("export function advance(n:number){let i=0;i+=n;return i}")
    (root / "main.ts").write_text("import {advance} from './lib'; advance('2')")
    args = [cli, "verify", "--root", root, "--application", "--standard-globals", "--standard-collections",
            "--closed-jsx", "--closed-collections", "--immutable-data"]
    open_report = json.loads(subprocess.run(args, capture_output=True, timeout=90).stdout)
    out = subprocess.run([*args, "--closed-calls"], capture_output=True, timeout=90)
    report = json.loads(out.stdout)
    combined.validate(report)
    if out.returncode != 1 or report["state_binding"] == open_report["state_binding"]:
        raise RuntimeError("caller analysis must bind its policy and expose the incompatible addition")
    state, = (c for c in report["project"]["modules"]["lib.js"]["checks"] if c["kind"] == "binding_state")
    for engine in ("node", "bun"):
        actual = subprocess.run([engine, "-e", "let i=0; i+='2'; console.log(typeof i)"],
                                capture_output=True, text=True, timeout=10, check=True).stdout.strip()
        if state["state"]["transitions"][0]["output"] != actual:
            raise RuntimeError("incorrect addition kind")
    graph = report["project"].pop("caller_graph")
    if combined.is_valid(report):
        raise RuntimeError("missing consumer graph")
    report["policy"]["closed_calls"] = False
    if combined.is_valid(report):
        raise RuntimeError("accepted application argument evidence without its policy")
    report["project"]["caller_graph"] = graph
    report["policy"]["closed_calls"] = True
    report["semantic_model"] = "compiled-application-contracts-v37"
    if combined.is_valid(report):
        raise RuntimeError("accepted closed calls before introduction")
