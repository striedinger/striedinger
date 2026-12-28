from copy import deepcopy
import hashlib
import json
import os
from pathlib import Path
import subprocess

from jsonschema import ValidationError

from linked_render_cases import snapshot
from loading_evidence import digest
from pr_gate import gate, git, verify_results

METHOD = "component_render_replay"


def sources(side):
    label = "A" if side == 0 else "B"
    name = "text" if side == 0 else "caption"
    role = 'role="status"' if side == 0 else 'aria-live="polite"'
    dep = 'import {decorate} from "./lib.js";'
    return {
        "apps/web/lib.ts": 'export function decorate(s){return "🥑"+s}',
        "apps/web/list.tsx": dep + 'export function A(){return <span>Same</span>}'
                             'export function List({items:data=[],other}){return <p>{Array.isArray(data)&&'
                             'Array.isArray(other)&&data!==other?decorate("' + label + '"):"same"}</p>}',
        "apps/web/message.tsx": dep + 'export function Message({' + name + ':s}){'
                               'return <span>{decorate(s+"' + label + '")}</span>}',
        "apps/web/object.tsx": dep + 'export function View({cfg}){if(Array.isArray(cfg)||typeof cfg!=="object")'
                              'throw 0;return <span>{decorate("' + label + '")}</span>}',
        "apps/web/plain.tsx": dep + 'export function Plain(){return <span>{decorate("' + label + '")}</span>}',
        "apps/web/role.tsx": dep + 'export function Role(){return <div ' + role + '>{decorate("x")}</div>}',
    }


def native(folder, report, fixture=None):
    for i in range(2):
        root = folder / f"native-inputs-{i}"
        files = (fixture or sources)(i)
        for name, text in files.items():
            source = root / "source" / Path(name).name
            source.parent.mkdir(parents=True, exist_ok=True)
            source.write_text(text)
        project = root / "tsconfig.json"
        project.write_text(json.dumps({"compilerOptions": report["compiler"]["options"],
                                       "files": ["source/" + Path(k).name for k in files]}))
        subprocess.run(["pnpm", "exec", "tsc", "-p", project], check=True, timeout=30)
        out = root / "out"
        jobs = []
        for row in report["changes"]:
            w = row["replay"]
            for m in w["graphs"][i]["modules"]:
                if hashlib.sha256((out / m["path"]).read_bytes()).hexdigest() != m["sha256"]:
                    raise ValueError("Different native component emission")
            jobs.append([row["runtime_path"], w["export"], w["props"]])
        driver = """
import {createRequire,registerHooks} from "node:module";
import {pathToFileURL} from "node:url";
const peers=createRequire(import.meta.resolve("@testing-library/react"));
const jsx=pathToFileURL(peers.resolve("react/jsx-runtime")).href;
registerHooks({resolve(s,c,next){
  if(s==="react/jsx-runtime")return {url:jsx,shortCircuit:true};
  return next(s,c);
}});
const {createElement}=peers("react");
const {renderToStaticMarkup}=peers("react-dom/server");
const markup=[];
for(const [file,name,props] of JSON.parse(process.argv[2])){
  const module=await import(pathToFileURL(process.argv[1]+"/"+file));
  markup.push(renderToStaticMarkup(createElement(module[name],props)));
}
console.log(JSON.stringify(markup));
"""
        raw = subprocess.check_output(["node", "--input-type=module", "-e", driver, out, json.dumps(jobs)],
                                      env={"PATH": os.environ["PATH"], "NODE_ENV": "production"}, timeout=20)
        if json.loads(raw) != [row["replay"]["html"][i] for row in report["changes"]]:
            raise ValueError("Different component HTML under native React")


def mutations(report):
    for field in ("binding", "props", "hash", "duplicate", "shape", "declaration", "bounds", "prototype",
                  "choice", "order", "worker", "shared", "byte", "proof", "empty", "receipt"):
        altered = deepcopy(report)
        receipt = altered[METHOD]
        rows = [r for r in altered["changes"] if r["method"] == METHOD]
        w = rows[0]["replay"]
        if field == "binding":
            w["bindings"][0]["items"] = [0, 1]
        elif field == "props":
            w["props"]["ignored"] = []
            w["props_sha256"] = digest(w["props"])
        elif field == "hash":
            w["props_sha256"] = "0" * 64
        elif field == "duplicate":
            w["bindings"][1]["items"] = [5, 5]
        elif field == "shape":
            w["props"]["items"] = {}
            w["props_sha256"] = digest(w["props"])
        elif field == "declaration":
            w["declarations"][0][1] = w["bindings"][0]["items"][0]
        elif field == "bounds":
            receipt["linker"]["input_search"]["keys"] = 49
        elif field == "prototype":
            w["bindings"][0]["__proto__"] = w["bindings"][0]["items"]
            w["props"]["__proto__"] = []
            w["props_sha256"] = digest(w["props"])
        elif field == "choice":
            w["shape"] = "string"
        elif field == "order":
            receipt["linker"]["order"].reverse()
            receipt["linker"]["order"][1] = 0
        elif field == "worker":
            receipt["worker_sha256"] = "0" * 64
        elif field == "shared":
            for row in rows:
                row["replay"]["graphs"][0]["modules"][1]["sha256"] = "0" * 64
        elif field == "byte":
            w["first_different_byte"] += 1
        elif field == "proof":
            receipt["linker"]["abstract_rule"]["sha256"] = "0" * 64
        elif field == "empty":
            rows[3]["replay"]["shape"] = "record"
        else:
            del altered[METHOD]
        receipt["witnesses_sha256"] = digest(rows)
        try:
            verify_results(altered, 1)
        except (ValueError, ValidationError):
            continue
        raise ValueError(f"Accepted altered component evidence for {field}")


def blocked(side):
    label = "A" if not side else "B"
    dep = 'import {label} from "./lib.js";'
    render = 'export function View({items}){return <div>{CONDITION?"' + label + '":label}</div>}'
    pairs = {
        "provider": dep + render.replace("CONDITION", "false"),
        "hidden": dep + render.replace("CONDITION", "items?.length===4"),
        "mutual": dep + render.replace("CONDITION", "label==='A'"),
        "pending": dep + 'Promise.resolve().then(()=>1);' + render.replace("CONDITION", "true"),
        "thrown": dep + 'throw 1;' + render.replace("CONDITION", "true"),
        "missing": dep + 'import "./absent";' + render.replace("CONDITION", "true"),
        "random": dep + 'const {random:f}=Math;try{f()}catch{}' + render.replace("CONDITION", "true"),
        "async": dep + render.replace("CONDITION", "true").replace("function", "async function"),
        "dynamic": dep + render.replace("CONDITION", "true") + 'import("./lib");',
    }
    return {"apps/web/lib.ts": 'export const label="' + label + '"'} | {
        "apps/web/" + k + ".tsx": v for k, v in pairs.items()}


def wide_sources(side, blocked=False):
    prefix = 'import {fill} from "./pad.js";export function Wide(){return <>{'
    suffix = '}</>}'
    letter = '"B"' if side else '"A"'
    emoji = '"😁"' if side else '"😀"'
    escaped = 'fill("\\x01",10921)+'
    if blocked:
        rows = {
            "bomLong": '"\\uFEFF"+fill("x",32765)+' + letter,
            "long": 'fill("😀",8192)+' + letter,
            "single": 'fill("x",32767)+' + ('"é"' if side else '"a"'),
            "expanded": escaped + ('"12345678"' if side else '"123456"'),
            "nul": 'fill("x",12000)+"\\x00"+' + letter,
            "surrogate": 'fill("x",12000)+"\\uD800"+' + letter,
            "same": 'fill("x",12000)+(' + letter + '?"OK":"bad")',
        }
    else:
        rows = {
            "emoji": 'fill("😀",8191)+' + emoji,
            "escaped": escaped + ('"1234567"' if side else '"123456"'),
            "prefix": 'fill("x",32767)+' + ('"x"' if side else '""'),
            "mark": '"\\uFEFF"+fill("x",32764)+' + letter,
            "unicode": 'fill("é",5000)+' + ('"é"' if side else '"e\\u0301"'),
        }
    return {"apps/web/pad.ts": "export function fill(s,n){return s.repeat(n)}"} | {
        "apps/web/" + k + ".tsx": prefix + expr + suffix for k, expr in rows.items()}


def tamper_bytes(report):
    for field in ("stale", "digest", "suffix", "early", "late", "float", "bytes", "json", "bound", "pair_bound"):
        changed = deepcopy(report)
        receipt = changed[METHOD]
        rows = changed["changes"]
        witness = rows[0]["replay"]
        if field == "stale":
            receipt["schema_version"] = "parity.component-render-replay.v4"
        elif field == "digest":
            witness["html_sha256"].reverse()
        elif field == "suffix":
            rows[4]["replay"]["html"][1] += "!"
        elif field == "early":
            witness["first_different_byte"] = 8191
        elif field == "late":
            rows[1]["replay"]["first_different_byte"] += 1
        elif field == "float":
            witness["first_different_byte"] = float(witness["first_different_byte"])
        elif field in ("bytes", "json"):
            target = rows[int(field == "json")]["replay"]
            target["html"][1] += "!"
            target["html_sha256"][1] = hashlib.sha256(target["html"][1].encode()).hexdigest()
        elif field == "bound":
            receipt["linker"]["html_bytes"] += 1
        else:
            receipt["linker"]["html_pair_json_bytes"] += 1
        receipt["witnesses_sha256"] = digest(rows)
        try:
            verify_results(changed, 1)
        except (ValueError, ValidationError):
            continue
        raise ValueError(f"Accepted altered HTML for {field}")


def check_wide_html(cli, folder):
    repo = folder / "wide-html"
    repo.mkdir()
    git(repo, "init", "-q")
    commits = [snapshot(repo, wide_sources(i)) for i in range(2)]
    for i, order in enumerate([commits, commits[::-1]]):
        output = folder / f"wide-{i}"
        summary = gate(cli, repo, *order, output)
        report = json.loads((output / "runtime.json").read_bytes())
        rows = report["changes"]
        if summary["exit"] != 1 or [r["method"] for r in rows] != [METHOD] * 5:
            raise RuntimeError((summary, [(r["runtime_path"], r["method"]) for r in rows]))
        for row, offset in zip(rows, [32767, 10927, 32767, 32767, 10000], strict=True):
            if row["replay"]["first_different_byte"] != offset:
                raise RuntimeError(row["runtime_path"])
        if not i:
            native(folder / "wide-native", report, wide_sources)
            tamper_bytes(report)
    a, b = [snapshot(repo, wide_sources(i, True)) for i in range(2)]
    proc = subprocess.run([cli, "emission", "--runtime", "--against", a, "--candidate", b, "--root", "apps/web"],
                          cwd=repo, capture_output=True, timeout=60)
    report = json.loads(proc.stdout)
    verify_results(report, proc.returncode)
    if (proc.returncode != 2 or report["coverage"]["unresolved"] != 7
            or report[METHOD]["linker"]["attempted"] != 7 or report[METHOD]["linker"]["failed_batches"]):
        raise RuntimeError((report["coverage"], [r["runtime_path"] for r in report["changes"] if r["method"] == METHOD]))
    print("Checked UTF-8, end-of-string, escaped JSON budgets, Node replay and ten HTML evidence mutations")


def check_component_inputs(cli, folder):
    check_wide_html(cli, folder)
    repo = folder / "component-inputs"
    repo.mkdir()
    git(repo, "init", "-q")
    commits = [snapshot(repo, sources(i)) for i in range(2)]
    for i, order in enumerate([commits, commits[::-1]]):
        output = folder / f"component-report-{i}"
        summary = gate(cli, repo, *order, output)
        report = json.loads((output / "runtime.json").read_bytes())
        if (summary["exit"] != 1 or summary["coverage"]["different"] != 5
                or [r["method"] for r in report["changes"]] != [METHOD] * 4 + ["linked_render_replay"]):
            raise RuntimeError((summary, report.get(METHOD)))
        a, b, c, d = [r["replay"] for r in report["changes"][:4]]
        if (a["props"] != {"items": [], "other": []} or b["props"] != {"caption": "a", "text": "a"}
                or c["props"] != {"cfg": {}} or d["props"] != {} or a["export"] != "List"):
            raise ValueError("Unexpected component inputs")
        if not i:
            native(folder, report)
            mutations(report)
    a, b = [snapshot(repo, blocked(i)) for i in range(2)]
    proc = subprocess.run([cli, "emission", "--runtime", "--against", a, "--candidate", b, "--root", "apps/web"],
                          cwd=repo, capture_output=True, timeout=60)
    report = json.loads(proc.stdout)
    verify_results(report, proc.returncode)
    if (proc.returncode != 2 or any(r["method"] == METHOD for r in report["changes"])
            or report[METHOD]["linker"]["failed_batches"] or report[METHOD]["linker"]["attempted"] < 4):
        raise RuntimeError(([r["runtime_path"] for r in report["changes"] if r["method"] == METHOD], report.get(METHOD)))
    print("Checked four component input shapes, native React, changed graphs, mixed methods and 16 mutations")
