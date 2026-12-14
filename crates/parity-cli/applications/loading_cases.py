from copy import deepcopy
import hashlib
from itertools import count
import json
import subprocess

from jsonschema import ValidationError

from loading_evidence import PIN, PROOF
from loading_external import check_external_loading
from pr_gate import verify_results


HOST = """
import {registerHooks} from "node:module";
import {pathToFileURL} from "node:url";
const root=pathToFileURL("entry.mjs").href;
const token=Object.freeze(Object.create(null));
registerHooks({resolve(specifier, context, next){
  if (context.parentURL === root && specifier === "./extra.mjs" && RESTRICT) throw token;
  return next(specifier,context);
}});
try {
  await import(root);
  console.log("linked");
} catch (error) {
  if (error !== token) throw error;
  console.log("denied");
}
"""


def check_theorems():
    source = PROOF.read_bytes()
    if hashlib.sha256(source).hexdigest() != PIN:
        raise ValueError("Changed loading proof")
    result = subprocess.run(["lean", "-M2048", "-T200000", "--stdin"], input=source,
                            capture_output=True, timeout=20, check=True)
    expected = [f"'Parity.ModuleLoading.{key}' does not depend on any axioms"
                for key in ("succeeds", "rejects", "sameOutcome", "distinguished")]
    if result.stderr or result.stdout.decode().splitlines() != expected:
        raise RuntimeError("Unaudited module loading dependencies")


def check_tampering(report, side):
    for name in ("missing", "worker", "abstract", "proof", "count", "root", "denied", "context", "wrong_side",
                 "span", "referrer", "duplicate", "extra", "cut", "failure", "shared", "hash", "profile"):
        bad = deepcopy(report)
        receipt = bad["loading_replay"]
        witness = bad["changes"][0]["replay"]
        graph = witness["graphs"][side]
        edge = graph[0]["requests"][0]
        if name == "missing":
            del bad["loading_replay"]
        elif name == "worker":
            receipt["worker_sha256"] = "0"*64
        elif name == "abstract":
            receipt["abstract_rule"]["checked_during_emission"] = True
        elif name == "proof":
            receipt["abstract_rule"]["sha256"] = "0"*64
        elif name == "count":
            receipt["attempted_modules"] = 0
        elif name == "root":
            graph[0]["sha256"] = "0"*64
        elif name == "denied":
            witness["denied"] = "./base.mjs"
        elif name == "context":
            graph[0]["path"] = "other.mjs"
        elif name == "wrong_side":
            witness["side"] = 1-side
        elif name == "span":
            edge["span"] = [1, 2]
        elif name == "referrer":
            edge["target"] = "other.mjs"
        elif name == "duplicate":
            graph[0]["requests"].append(edge)
        elif name == "extra":
            graph.append(graph[-1])
        elif name == "cut":
            graph.pop()
        elif name == "failure":
            witness["observations"]["control"][side] = "denied"
        elif name == "shared":
            witness["observations"]["shared_restricted"].reverse()
        elif name == "hash":
            graph[1]["sha256"] = "0"*64
        else:
            bad["semantic_model"] = "isolated-esm-regexp-v1"
        encoded = json.dumps(bad["changes"], sort_keys=True, separators=(",", ":")).encode()
        receipt["witnesses_sha256"] = hashlib.sha256(encoded).hexdigest()
        try:
            verify_results(bad, 1)
        except (ValueError, ValidationError):
            continue
        raise RuntimeError(f"Accepted changed loading evidence {name}")


def check_loading(cli, folder):
    check_theorems()
    ids = count()

    def run(pair, code, *flags):
        trial = folder / "loading" / str(next(ids))
        roots = [trial / str(i) for i in (0, 1)]
        for root, files in zip(roots, pair, strict=True):
            for key, text in files.items():
                path = root / key
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_text(text)
        proc = subprocess.run([cli, "emission", "--runtime", *flags, *roots], capture_output=True, timeout=30)
        report = json.loads(proc.stdout)
        verify_results(report, proc.returncode)
        if proc.returncode != code:
            raise RuntimeError((code, proc.returncode, report.get("loading_replay"), report["coverage"]))
        return report, roots

    deps = {"base.mjs": 'import "./extra.mjs";export const value=3;', "extra.mjs": "export const n=1;"}
    body = 'import {value} from "./base.mjs"; export function run(){return value}'
    larger = 'import "./extra.mjs"; import "./extra.mjs";' + body
    pair = [{**deps, "entry.mjs": source} for source in (body, larger)]
    for side in (1, 0):
        report, roots = run(pair if side else pair[::-1], 1)
        row, = report["changes"]
        witness = row["replay"]
        if (report["evidence_kind"] != "runtime_loading_replay" or witness["denied"] != "./extra.mjs"
                or witness["side"] != side or len(witness["graphs"][side][0]["requests"]) != 2):
            raise RuntimeError(row)
        check_tampering(report, side)
        for i, root in enumerate(roots):
            for restrict in (False, True):
                observed = subprocess.check_output(
                    ["node", "--permission", f"--allow-fs-read={root}", "--input-type=module", "-"],
                    cwd=root, input=HOST.replace("RESTRICT", json.dumps(restrict)), text=True, timeout=10)
                label = "restricted" if restrict else "control"
                if observed.strip() != witness["observations"][label][i]:
                    raise RuntimeError("Native import disagrees with VM link")

    blocked = [
        'import "./missing.mjs";', 'import "node:fs";', 'import {absent} from "./extra.mjs";export {absent};',
        'import "./extra.mjs" with {type:"json"};', 'import("./extra.mjs");',
        'import "./ambiguous";', 'import "./loop";',
    ]
    files = {**deps, "ambiguous.js": "export {};", "ambiguous/index.js": "export {};"}
    files.update({f"d{i}.js":f'import "./d{i+1}";' for i in range(16)})
    files.update({"d16.js":"export {};", "loop.js":'import "./d0";'})
    pair_blocked = [{**files, **{f"{i}.mjs": (text if b else "") + "throw 1;" for i, text in enumerate(blocked)}}
                    for b in (False, True)]
    report, _ = run(pair_blocked, 2)
    if report["coverage"]["different"] or report["coverage"]["unresolved"] != len(blocked):
        raise RuntimeError("Uncontrolled link earned credit")
    report, _ = run(pair, 2, "--assume-global-undefined")
    if "loading_replay" in report:
        raise RuntimeError("Replay leaked to another contract")

    cycle = [{"entry.mjs": ('export * from "./dep.mjs";' if b else '') + 'throw 1;',
              "dep.mjs":'import "./entry.mjs";export const n=await 1;'} for b in (False, True)]
    report, _ = run(cycle, 1)
    if report["loading_replay"]["confirmed_modules"] != 1:
        raise RuntimeError("Cycle or top-level await prevented linkage")

    different_providers = [
        {"entry.mjs":'import {a} from "./api.mjs";export {a};', "api.mjs":"export const a=1;"},
        {"entry.mjs":'import {b} from "./api.mjs";import "./side.mjs";export {b};',
         "api.mjs":"export const b=1;"},
    ]
    for tree in different_providers:
        tree["side.mjs"] = "export {};"
    report, _ = run(different_providers, 2)
    if (report["loading_replay"]["status"] != "INCONCLUSIVE"
            or any(r["method"] == "loading_replay" for r in report["changes"])):
        raise RuntimeError("Two incompatible dependency contexts accepted")
    overflow = [{**deps, **{f"file{i}.mjs": tree["entry.mjs"] for i in range(65)}} for tree in pair]
    report, _ = run(overflow, 2)
    if report["coverage"]["different"] != 64 or report["coverage"]["unresolved"] != 1:
        raise RuntimeError("Loading budget failed to block")
    check_external_loading(run, HOST)
    print("Checked static loading with native Node hooks, cycles, failed controls, budgets, 18 evidence mutations and four Lean theorems")
