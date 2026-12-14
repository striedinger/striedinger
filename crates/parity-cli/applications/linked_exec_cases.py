from copy import deepcopy
import hashlib
import json
from pathlib import Path
import subprocess

from jsonschema import ValidationError

from linked_render_cases import snapshot
from loading_evidence import digest
from pr_gate import gate, git, verify_results


METHOD = "linked_exec_replay"
PIN = "85fb8191b71909f444da24cac7e43a48c871d39e9239b39abc5f3aa4b0a67899"


def fixture(side):
    role = 'aria-live="polite"' if side else 'role="status"'
    pattern = "/z/u" if side else "/z/"
    return {
        "apps/web/lib.ts": 'export function prepare(x){return x.trim()}',
        "apps/web/call.ts": 'import {prepare} from "./lib.js";'
                            'export function parse(x){const p=' + pattern +
                            ';try{return p.test(prepare(x))}finally{void 1}}',
        "apps/web/empty.ts": 'import {prepare} from "./lib.js";'
                             'export function parse(x){if(x)return null;return ' + pattern + '.test(prepare(x))}',
        "apps/web/split.ts": 'import {prepare} from "./lib.js";'
                             'export function parse(x){const t=prepare(x).replaceAll(/k/gu,"");'
                             'return t.split(' + pattern + ')}',
        "apps/web/triple.ts": 'import {prepare} from "./lib.js";'
                              'export function parse(x){/x/.test(prepare(x)); /y/u.exec(x);'
                              'return ' + pattern + '.test(x)}',
        "apps/web/unicode.ts": 'import {prepare} from "./lib.js";'
                               'export function parse(x){for(const re of [/x/u,/y/,/z/u])re.exec(prepare(x));'
                               'try{return ' + pattern + '.test(x)}catch(e){throw e}}',
        "apps/web/view.tsx": 'import {prepare} from "./lib.js";'
                             'export function Notice(){return <p ' + role + '>{prepare("a")}</p>}',
    }


def native(folder, report, order):
    for side, revision in enumerate(order):
        root = folder / f"native-exec-{side}"
        files = fixture(revision)
        for key, source in files.items():
            path = root / "source" / Path(key).name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(source)
        project = root / "config.json"
        project.write_text(json.dumps({"compilerOptions": report["compiler"]["options"],
                                       "files": ["source/" + Path(k).name for k in files]}))
        subprocess.run(["pnpm", "exec", "tsc", "-p", project], check=True, timeout=30)
        out = root / "out"
        (out / "package.json").write_text('{"type":"module"}')
        rows = [row for row in report["changes"] if row["method"] == METHOD]
        for row in rows:
            for m in row["replay"]["graphs"][side]["modules"]:
                if hashlib.sha256((out / m["path"]).read_bytes()).hexdigest() != m["sha256"]:
                    raise RuntimeError("Different exec fixture emission")
        driver = """
import {parse as a} from "./call.js";
import {parse as b} from "./empty.js";
import {parse as c} from "./split.js";
import {parse as d} from "./triple.js";
import {parse as e} from "./unicode.js";
const saved = RegExp.prototype.exec;
const read=Object.getOwnPropertyDescriptor(RegExp.prototype,"unicode").get;
const off={},on={};
let trace="", skip=0;
Object.defineProperty(RegExp.prototype,"exec",{configurable:true,get(){
  const flag=Reflect.apply(read,this,[]);
  if(typeof flag!=="boolean")throw null;
  trace+=flag?"1":"0";
  if(trace.length<=skip)return saved;
  throw flag?on:off;
}});
function outcome(f,x,n=0){
  trace="";
  skip=n;
  try{f(x)}catch(e){
    if(trace.length===n+1 && (e===off||e===on))return [trace,e===on];
  }
  return null;
}
console.log(JSON.stringify([outcome(a,"a"),outcome(b,""),outcome(c,"a",1),outcome(d,"a",2),outcome(e,"a",3),outcome(b,"a")]));
"""
        (out / "driver.mjs").write_text(driver)
        for command in (["node", "--permission", f"--allow-fs-read={out}"], ["bun", "--no-install"]):
            values = subprocess.check_output([*command, "driver.mjs"], cwd=out, timeout=15)
            expected = [[r["replay"]["runs"][0][side], r["replay"]["escaped_unicode"][side]] for r in rows]
            if json.loads(values) != expected + [None]:
                raise RuntimeError("Different linked exec outcomes")


def tamper(report):
    for field in ("worker", "proof", "tokens", "order", "reads", "arity", "graph", "declaration", "budget",
                  "bytes", "missing", "providers", "inputs", "policy", "receipt", "render", "shared",
                  "version", "prefix", "terminal", "long", "discord", "numeric"):
        altered = deepcopy(report)
        receipt = altered[METHOD]
        rows = [row for row in altered["changes"] if row["method"] == METHOD]
        witness = rows[0]["replay"]
        graph = witness["graphs"][0]
        if field == "worker":
            receipt["worker_sha256"] = "0" * 64
        elif field == "proof":
            receipt["linker"]["abstract_rule"]["sha256"] = "0" * 64
        elif field == "tokens":
            witness["escaped_unicode"].reverse()
        elif field == "order":
            witness["runs"][1].reverse()
        elif field == "reads":
            receipt["linker"]["max_reads_per_call"] = 2
        elif field == "version":
            receipt["schema_version"] = "parity.linked-exec-replay.v1"
        elif field == "prefix":
            rows[2]["replay"]["forwarded_unicode"][0] = False
        elif field == "terminal":
            rows[2]["replay"]["runs"][3][0] = "00"
        elif field == "long":
            rows[4]["replay"]["forwarded_unicode"].append(False)
        elif field == "discord":
            rows[2]["replay"]["runs"] = [["00", "11"], ["11", "00"]] * 2
        elif field == "numeric":
            rows[2]["replay"]["runs"][2][0] = 10
        elif field == "arity":
            witness["inputs"] = ["a"] * 7
        elif field == "graph":
            graph["modules"][0]["requests"][0]["target"] = "other.js"
        elif field == "declaration":
            witness["declarations"][0] = [0, 0]
        elif field == "budget":
            receipt["linker"]["attempted"] = 1
        elif field == "bytes":
            graph["modules"][1]["sha256"] = "0" * 64
        elif field == "missing":
            graph["modules"].pop()
        elif field == "providers":
            graph["providers"]["react"] = {}
        elif field == "inputs":
            witness["inputs"] = ["a", ""]
        elif field == "policy":
            receipt["linker"]["installation"] = "before_evaluation"
        elif field == "receipt":
            del altered[METHOD]
        elif field == "shared":
            for row in rows:
                for world in row["replay"]["graphs"]:
                    world["modules"][1]["sha256"] = "0" * 64
        elif field == "render":
            del altered["linked_render_replay"]
        receipt["witnesses_sha256"] = digest(rows)
        try:
            verify_results(altered, 1)
        except (ValidationError, ValueError):
            continue
        raise RuntimeError(f"Accepted altered exec evidence for {field}")


def unsupported(side):
    pattern = "/z/u" if side else "/z/"
    prefix = 'import {test} from "./library";export function run(x){const p=' + pattern + ';'
    rows = {
        "library": 'export function test(x){return ' + pattern + '.test(x)}',
        "provider": prefix + 'return test(x)}',
        "caught": prefix + 'try{return p.test(test.name)}catch{return false}}',
        "replace": prefix + 'try{return p.test(test.name)}finally{throw 1}}',
        "twice": prefix + 'try{p.test(x)}catch{}return p.test(x)}',
        "limit": prefix + 'for(let i=0;i<4;i++)/x/.test(x);return p.exec(x)}',
        "laterCatch": prefix + '/x/u.test(x);try{return p.test(x)}catch{return false}}',
        "laterFinally": prefix + '/x/.test(x);try{return p.exec(x)}finally{throw 1}}',
        "laterExtra": prefix + '/x/u.test(x);try{return p.test(x)}finally{try{p.exec(x)}catch{}}}',
        "invalid": prefix + 'try{RegExp.prototype.exec}catch{}return p.exec(x)}',
        "shadow": prefix + 'Object.defineProperty(p,"exec",{value:()=>null});return p.test(x)}',
        "abrupt": prefix + 'return p.test({toString(){throw 1}})}',
        "empty": prefix + 'return x.length===3 && p.test(x)}',
        "frozen": 'Object.freeze(RegExp.prototype);' + prefix + 'return p.test(x)}',
        "other": prefix + 'throw Object.freeze(Object.create(null))}',
        "ambient": prefix + 'const {random:f}=Math;try{f()}catch{}return p.test(x)}',
        "pending": prefix + 'Promise.resolve().then(()=>1);return p.test(x)}',
        "foreign": 'import "./missing";' + prefix + 'return p.test(x)}',
        "async": prefix.replace("function run", "async function run") + 'return p.test(x)}',
    }
    return {"apps/web/" + k + ".ts": v for k, v in rows.items()}


def check_linked_exec(cli, folder):
    source = Path(__file__).resolve().parents[2] / "parity-core/proofs/LinkedExec.lean"
    proof = source.read_bytes()
    if hashlib.sha256(proof).hexdigest() != PIN:
        raise ValueError("Unexpected linked exec proof")
    lean = subprocess.run(["lean", "-M2048", "-T200000", "--stdin"], input=proof, capture_output=True,
                          check=True, timeout=20)
    names = ("normalFinally", "replaced", "exactTrace", "separates", "crossed", "caught")
    if lean.stderr or lean.stdout.decode().splitlines() != [
            f"'Parity.LinkedExec.{name}' does not depend on any axioms" for name in names]:
        raise ValueError("Unapproved linked exec proof dependencies")
    repo = folder / "linked-exec"
    repo.mkdir()
    git(repo, "init", "-q")
    commits = [snapshot(repo, fixture(i)) for i in range(2)]
    for order in [(0, 1), (1, 0)]:
        output = folder / f"linked-exec-{order[0]}"
        summary = gate(cli, repo, commits[order[0]], commits[order[1]], output)
        report = json.loads((output / "runtime.json").read_bytes())
        if (summary["exit"] != 1 or summary["coverage"]["different"] != 6
                or [row["method"] for row in report["changes"]] != [METHOD] * 5 + ["linked_render_replay"]):
            raise RuntimeError((summary, report.get(METHOD)))
        cases = (("a", []), ("", []), ("a", [True]), ("a", [False, True]), ("a", [True, False, True]))
        for row, (arg, prior) in zip(report["changes"][:5], cases, strict=True):
            witness = row["replay"]
            if (witness["inputs"] != [arg] or witness["escaped_unicode"] != list(map(bool, order))
                    or witness["forwarded_unicode"] != prior):
                raise RuntimeError(witness)
        if order[0] == 0:
            native(folder, report, order)
            tamper(report)
    a, b = [snapshot(repo, unsupported(i)) for i in range(2)]
    proc = subprocess.run([cli, "emission", "--runtime", "--against", a, "--candidate", b, "--root", "apps/web"],
                          cwd=repo, capture_output=True, timeout=60)
    report = json.loads(proc.stdout)
    verify_results(report, proc.returncode)
    if (proc.returncode != 2 or any(r["method"] == METHOD for r in report["changes"])
            or report[METHOD]["linker"]["failed_batches"] or report[METHOD]["linker"]["attempted"] < 7):
        raise RuntimeError(([r["runtime_path"] for r in report["changes"] if r["method"] == METHOD], report.get(METHOD)))
    print("Checked linked exec, mixed renders, token identity on Node and Bun, 23 mutations and six Lean rules")
