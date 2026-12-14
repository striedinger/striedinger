from copy import deepcopy
import hashlib
import json
import subprocess

from jsonschema import ValidationError

from loading_batches import rehash_trial
from loading_evidence import FUNCTION_PIN, FUNCTION_PROOF
from pr_gate import verify_results


OBSERVER = """
import * as ns from "./entry.mjs";
const kinds = new Map([
  [Object.getPrototypeOf(function(){}), "ordinary"],
  [Object.getPrototypeOf(async function(){}), "async"],
  [Object.getPrototypeOf(function*(){}), "generator"],
  [Object.getPrototypeOf(async function*(){}), "async_generator"]
]);
const f = ns.publicName;
throw { observed: {
  name: f.name, length: f.length, kind: kinds.get(Object.getPrototypeOf(f)),
  own_prototype: Object.hasOwn(f, "prototype")
} };
"""
LAUNCH = """
try {
  await import("./entry.mjs");
} catch (error) {
  if (!error.observed) throw error;
  console.log(JSON.stringify(error.observed));
}
"""


def check_proof():
    source = FUNCTION_PROOF.read_bytes()
    if hashlib.sha256(source).hexdigest() != FUNCTION_PIN:
        raise ValueError("Changed function instantiation proof")
    result = subprocess.run(["lean", "-M2048", "-T200000", "--stdin"], input=source,
                            capture_output=True, timeout=20, check=True)
    expected = [f"'Parity.FunctionInstantiation.{key}' does not depend on any axioms"
                for key in ("stopped", "count", "length", "agrees", "distinguished")]
    if result.stderr or result.stdout.decode().splitlines() != expected:
        raise RuntimeError("Unexpected function theorem dependencies")


def check_tampering(report):
    for key in ("span", "initializer", "name", "prototype", "kind", "reverse", "length", "equal",
                "method", "version", "proof", "rule"):
        bad = deepcopy(report)
        receipt = bad["loading_replay"]
        row, = bad["changes"]
        trial = row["replay"]
        declarations = trial["declarations"]
        observed = trial["observations"]
        pair = observed["original_graph"]
        if key == "span":
            declarations[0]["span"].reverse()
        elif key == "initializer":
            declarations[0]["initializers"][0] = True
        elif key == "name":
            declarations[0]["name"] = "other"
        elif key == "prototype":
            pair[0]["own_prototype"] = False
        elif key == "kind":
            declarations[0]["generator"] = False
        elif key == "reverse":
            observed["candidate_graph"].reverse()
        elif key == "length":
            pair[1]["length"] += 1
        elif key == "equal":
            declarations[1] = declarations[0]
            for observations in observed.values():
                observations[1] = observations[0]
        elif key == "method":
            row["method"] = "loading_replay"
        elif key == "version":
            receipt["schema_version"] = "parity.loading-replay.v3"
        elif key == "proof":
            receipt["function_rule"]["checked_during_emission"] = True
        else:
            receipt["function_rule"]["sha256"] = "0"*64
        rehash_trial(bad)
        try:
            verify_results(bad, 1)
        except (ValueError, ValidationError):
            continue
        raise RuntimeError("Accepted altered function evidence " + key)


def check_functions(run):
    check_proof()
    pair = [{"observer.mjs": OBSERVER, "entry.mjs": 'import "./observer.mjs";' + source + 'throw 0;'}
            for source in ("function* first({a=1},[b=2],...xs){} export {first as publicName};",
                           "async function* last(a,b=1,c){} export {last as publicName};")]
    report, roots = run(pair, 1)
    row, = report["changes"]
    trial = row["replay"]
    if (row["method"] != "function_replay" or trial["export"] != "publicName"
            or [d["rest"] for d in trial["declarations"]] != [True, False]):
        raise RuntimeError("Expected a linked function difference")
    for engine in ("bun", "node"):
        for i, root in enumerate(roots):
            (root / "launch.mjs").write_text(LAUNCH)
            native = json.loads(subprocess.check_output([engine, "launch.mjs"], cwd=root, timeout=10))
            if any(pair[i] != native for pair in trial["observations"].values()):
                raise RuntimeError("Unexpected native cyclic function observation")
    check_tampering(report)
    cases = [
        ("export default function() {}", "export default async function() {}"),
        ("function a(){} export {a as f}", "function b(){} export {b as f}"),
        ("export function f(x,y=1,z){}", "export function f(x,y,z){}"),
        ("export function f(){}", "export async function f(){}"),
        ("export function* f(){}", "export async function* f(){}"),
    ]
    inputs = [{f"m{j}.mjs": 'import "pkg";'+c[i]+';throw 1;' for j, c in enumerate(cases)} for i in (0, 1)]
    for files in (inputs, inputs[::-1]):
        result, _ = run(files, 1)
        if any(r["method"] != "function_replay" for r in result["changes"]):
            raise RuntimeError("Missed a name, length or kind change")
    rejected = [
        ("export function f({x=0}){}", "export function f(x){}"),
        ("export function f(x,y=1){}", "export function f(x,...ys){}"),
        ("export const f = () => 1;", "export const f = async () => 1;"),
        ("function f(){} export default f", "async function f(){} export default f"),
        ("function local(){}", "async function local(){}"),
    ]
    files = [{f"m{j}.mjs": c[i]+';throw 1;' for j, c in enumerate(rejected)} for i in (0, 1)]
    for i, tree in enumerate(files):
        tree["leaf.mjs"] = "export const missing = 1;" if i else "export const other = 1;"
        tree["entry.mjs"] = 'import {missing} from "./leaf.mjs";'+cases[3][i]
    result, _ = run(files, 2)
    if (result["loading_replay"]["status"] != "INCONCLUSIVE"
            or any(r["method"] == "function_replay" for r in result["changes"])):
        raise RuntimeError("Unmatched controls or equal properties settled a function")
    print("Checked five Lean function theorems, native cyclic imports on Node and Bun, properties and tampering")
