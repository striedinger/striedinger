from copy import deepcopy
import hashlib
import json
from pathlib import Path
import subprocess

from jsonschema import ValidationError

from linked_render_cases import snapshot
from loading_evidence import digest
from pr_gate import gate, git, verify_results


METHOD = "linked_callback_replay"
PIN = "967dab62736a64b59fa0398b3bdf09711b1e63eda9cf11b987419a645411f7bf"


def fixture(side):
    arg = "function wrapper(v){return keep(v)}" if side else "keep"
    prefix = 'import {keep} from "./lib.js";'
    return {
        "apps/web/lib.ts": "export function keep(value){return !!value}",
        "apps/web/argument.ts": prefix + "export function run(a,b){if(a===b)return a.map(" + arg + ")}",
        "apps/web/local.ts": prefix + "export function run(){return [].filter(" + arg + ")}",
        "apps/web/regex.ts": prefix + "export function run(x){const p=/z/" + ("u" if side else "") +
                             ";return keep(1)&&p.test(x)}",
    }


def native(folder, report):
    for side in range(2):
        files = fixture(side)
        root = folder / f"native-callback-{side}"
        for key, source in files.items():
            path = root / "source" / Path(key).name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(source)
        project = root / "tsconfig.json"
        project.write_text(json.dumps({"compilerOptions": report["compiler"]["options"],
                                       "files": ["source/" + Path(k).name for k in files]}))
        subprocess.run(["pnpm", "exec", "tsc", "-p", project], check=True, timeout=30)
        out = root / "out"
        (out / "package.json").write_text('{"type":"module"}')
        rows = [row for row in report["changes"] if row["method"] == METHOD]
        for row in rows:
            for m in row["replay"]["graphs"][side]["modules"]:
                if hashlib.sha256((out / m["path"]).read_bytes()).hexdigest() != m["sha256"]:
                    raise ValueError("Changed callback fixture emission")
        driver = """
import {run as argument} from "./argument.js";
import {run as local} from "./local.js";
const items=[];
const tokens=[{},{}];
function observe(cb){
  const name=Object.getOwnPropertyDescriptor(cb,"name").value;
  throw tokens[["keep","wrapper"].indexOf(name)];
}
function read(fn,...args){
  try{fn(...args)}catch(e){return ["keep","wrapper"][tokens.indexOf(e)]}
}
Object.defineProperty(items,"map",{value:observe});
const saved=Array.prototype.filter;
let result;
try{
  Array.prototype.filter=observe;
  result=[read(argument,items,items),read(local),read(argument,items,[])];
}finally{Array.prototype.filter=saved}
console.log(JSON.stringify(result));
"""
        (out / "driver.mjs").write_text(driver)
        for command in (["node", "--permission", f"--allow-fs-read={out}"], ["bun", "--no-install"]):
            values = subprocess.check_output([*command, "driver.mjs"], cwd=out, timeout=15)
            if json.loads(values) != [row["replay"]["runs"][0][side] for row in rows] + [None]:
                raise ValueError("Different callback name observations")


def tamper(report):
    mutations = ("order", "names", "token", "worker", "arity", "argument", "proof", "duplicate",
                 "method", "budget", "provider", "mixed", "selector", "placement", "missing")
    for field in mutations:
        altered = deepcopy(report)
        receipt = altered[METHOD]
        rows = [row for row in altered["changes"] if row["method"] == METHOD]
        witness = rows[0]["replay"]
        probe = witness["callback"]
        if field == "order":
            witness["runs"][1].reverse()
        elif field == "names":
            probe["names"].reverse()
        elif field == "token":
            witness["runs"][2][0] = "unknown"
        elif field == "worker":
            receipt["worker_sha256"] = "0" * 64
        elif field == "arity":
            witness["arity"] = 0
        elif field == "argument":
            probe["arguments"][1] = [2, 1]
        elif field == "proof":
            receipt["linker"]["abstract_rule"]["sha256"] = "0" * 64
        elif field == "duplicate":
            probe["names"] = ["keep", "keep"]
            witness["runs"] = [["keep", "keep"]] * 4
        elif field == "method":
            probe["method"] = "reduce"
        elif field == "budget":
            receipt["linker"]["matching_calls"] = 2
        elif field == "provider":
            witness["graphs"][0]["providers"] = {"missing": {}}
        elif field == "mixed":
            for row in rows:
                row["replay"]["graphs"][0]["modules"][1]["sha256"] = "0" * 64
        elif field == "selector":
            altered["selector_evidence"]["changes"][0]["sha256"][0] = "0" * 64
        elif field == "placement":
            witness["installation"] = "guest"
        else:
            del altered[METHOD]
        receipt["witnesses_sha256"] = digest(rows)
        try:
            verify_results(altered, 1)
        except (ValidationError, ValueError):
            continue
        raise ValueError(f"Accepted tampered callback evidence for {field}")


def unsupported(side):
    name = "wrapped" if side else "direct"
    before = 'function direct(x){return x}function wrapped(x){return direct(x)}'
    call = 'x.map(' + name + ')'
    rows = {
        "caught": 'try{return CALL}catch{return 1}',
        "overridden": 'try{return CALL}finally{throw 1}',
        "twice": 'try{CALL}catch{}return CALL',
        "shadow": 'Object.defineProperty(x,"map",{value:()=>1});return CALL',
        "inert": 'if(x.length>3)return CALL',
        "renamed": 'Object.defineProperty(direct,"name",{value:"wrapped"});return CALL',
        "accessor": 'Object.defineProperty(direct,"name",{get(){return "direct"}});return CALL',
        "other": 'try{return CALL}catch{throw Object.freeze(Object.create(null))}',
        "ambient": 'const {random:f}=Math;try{f()}catch{}return CALL',
        "pending": 'Promise.resolve().then(()=>0);return CALL',
    }
    files = {k: before + 'export function run(x){' + v.replace("CALL", call) + '}' for k, v in rows.items()}
    files["captured"] = before + 'const fn=Array.prototype.map;export function run(x){x.map=fn;return ' + call + '}'
    files["foreign"] = 'import "./missing";' + before + 'export function run(x){return ' + call + '}'
    files["async"] = before + 'export async function run(x){return ' + call + '}'
    files["provider"] = 'export const enabled=' + ("true" if side else "false")
    files["dependent"] = 'import {enabled} from "./provider";' + before + 'export function run(x){if(enabled)return ' + call + '}'
    return {"apps/web/" + k + ".ts": v for k, v in files.items()}


def check_linked_callbacks(cli, folder):
    path = Path(__file__).resolve().parents[2] / "parity-core/proofs/CallbackNames.lean"
    proof = path.read_bytes()
    if hashlib.sha256(proof).hexdigest() != PIN:
        raise ValueError("Unexpected callback proof")
    lean = subprocess.run(["lean", "-M2048", "-T200000", "--stdin"], input=proof, capture_output=True,
                          check=True, timeout=20)
    names = ("ignoresAccessors", "selected", "identifies", "crossed")
    if lean.stderr or lean.stdout.decode().splitlines() != [
            f"'Parity.CallbackNames.{name}' does not depend on any axioms" for name in names]:
        raise ValueError("Unapproved callback proof dependencies")
    repo = folder / "linked-callback"
    repo.mkdir()
    git(repo, "init", "-q")
    commits = [snapshot(repo, fixture(i)) for i in range(2)]
    for order in [(0, 1), (1, 0)]:
        output = folder / f"callback-{order[0]}"
        summary = gate(cli, repo, commits[order[0]], commits[order[1]], output)
        report = json.loads((output / "runtime.json").read_bytes())
        if (summary["exit"] != 1 or summary["coverage"]["different"] != 3
                or [row["method"] for row in report["changes"]] != [METHOD, METHOD, "linked_exec_replay"]):
            raise RuntimeError((summary, report.get(METHOD)))
        for row, mode in zip(report["changes"][:2], ("own", "prototype"), strict=True):
            witness = row["replay"]
            if (witness["installation"] != mode
                    or witness["callback"]["names"] != [["keep", "wrapper"][i] for i in order]):
                raise ValueError(witness)
        if order[0] == 0:
            native(folder, report)
            tamper(report)
    a, b = [snapshot(repo, unsupported(i)) for i in range(2)]
    proc = subprocess.run([cli, "emission", "--runtime", "--against", a, "--candidate", b, "--root", "apps/web"],
                          cwd=repo, capture_output=True, timeout=60)
    report = json.loads(proc.stdout)
    verify_results(report, proc.returncode)
    if (proc.returncode != 2 or any(r["method"] == METHOD for r in report["changes"])
            or report[METHOD]["linker"]["failed_batches"] or report[METHOD]["linker"]["attempted"] < 9):
        raise RuntimeError(([r["runtime_path"] for r in report["changes"] if r["method"] == METHOD], report.get(METHOD)))
    print("Checked linked callbacks, mixed RegExp calls, native observations, 15 mutations and four Lean rules")
