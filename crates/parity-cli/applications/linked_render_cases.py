from copy import deepcopy
import hashlib
import json
import os
from pathlib import Path
import subprocess

from jsonschema import ValidationError

from loading_evidence import digest
from pr_gate import gate, git, verify_results
from web_gate import commit


METHOD = "linked_render_replay"


def snapshot(repo, files):
    for path, source in files.items():
        target = repo / path
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(source)
    git(repo, "add", "--force", ".")
    return commit(repo)


def fixture(side):
    role = 'aria-live="polite"' if side else 'role="status"'
    return {
        "packages/card/package.json": '{"name":"@workspace/card","exports":{"./*":"./src/*.tsx"}}',
        "packages/card/src/panel.tsx": 'export function Panel({text}){return <b>{text}</b>}',
        "apps/web/values.ts": 'export let value = 0; export function step(){value++}',
        "apps/web/again.ts": 'import {step} from "./values"; step(); export {value} from "./values";',
        "apps/web/left.ts": 'export {value} from "./again";export const hidden=1;export default 1;',
        "apps/web/right.ts": 'export {value} from "./values";export const hidden=1;export default 2;',
        "apps/web/join.ts": 'export * from "./left";export * from "./right";',
        "apps/web/bridge.ts": 'import {label} from "./card.js"; export function read(){return label()}',
        "apps/web/card.tsx": 'import {Panel} from "@workspace/card/panel"; import {read} from "./bridge";'
                             'import {value} from "./values.js"; import "./again"; import "./again.js";'
                             'export function label(){return "🍎"}'
                             'export function Card({strings:s}){return <div ' + role +
                             '><Panel text={s.title}/>{read()}{value}</div>}',
        "apps/web/local.tsx": 'import {value} from "./join";import * as ns from "./join";'
                              'export function Local(){return <p ' + role + '>{Object.keys(ns).join(",")}={value}</p>}',
    }


def native_check(folder, report):
    values = []
    for side in range(2):
        root = folder / ("native-render-" + str(side))
        files = fixture(side)
        for name, text in files.items():
            source = root / "source" / name
            source.parent.mkdir(exist_ok=True, parents=True)
            source.write_text(text)
        project = root / "config.json"
        project.write_text(json.dumps({"compilerOptions": report["compiler"]["options"],
                                       "files": ["source/" + k for k in files if not k.endswith(".json")]}))
        subprocess.run(["pnpm", "exec", "tsc", "-p", project], check=True, timeout=30)
        graph = report["changes"][0]["replay"]["graphs"][side]
        out = root / "out"
        for item in graph["modules"]:
            emitted = out / "apps/web" / item["path"]
            if hashlib.sha256(emitted.read_bytes()).hexdigest() != item["sha256"]:
                raise RuntimeError("Different native module emission")
        panel = out / "packages/card/src/panel.js"
        if hashlib.sha256(panel.read_bytes()).hexdigest() != graph["providers"]["@workspace/card/panel"]["sha256"]:
            raise RuntimeError("Different provider emission")
        driver = """
import {createRequire,registerHooks} from "node:module";
import {pathToFileURL} from "node:url";
const peers=createRequire(import.meta.resolve("@testing-library/react"));
const jsx=pathToFileURL(peers.resolve("react/jsx-runtime")).href;
const root=pathToFileURL(process.argv[1]+"/").href;
registerHooks({
  resolve(spec,context,next){
    if(spec==="@workspace/card/panel")return {url:root+"packages/card/src/panel.js",shortCircuit:true};
    if(spec==="react/jsx-runtime")return {url:jsx,shortCircuit:true};
    if(spec.startsWith("./")&&!spec.endsWith(".js"))return next(spec+".js",context);
    return next(spec,context);
  }
});
const react=peers("react");
const {renderToStaticMarkup}=peers("react-dom/server");
const {Card}=await import(root+"apps/web/card.js");
const {Local}=await import(root+"apps/web/local.js");
const show=(fn)=>renderToStaticMarkup(react.createElement(fn,{strings:{title:"a"}}));
console.log(JSON.stringify([show(Card),show(Local)]));
"""
        result = subprocess.check_output(["node", "--input-type=module", "-e", driver, out], text=True,
                                         env={"PATH": os.environ["PATH"], "NODE_ENV": "production"}, timeout=20)
        values.append(json.loads(result))
    if values != [[r["replay"]["html"][side] for r in report["changes"]] for side in range(2)]:
        raise RuntimeError("Linked fixture differs on native Node")


def tamper(report):
    for field in ("digest", "source", "module", "reach", "package", "order", "budget", "observations", "path",
                  "html", "edge", "audit", "node", "shape"):
        altered = deepcopy(report)
        receipt = altered[METHOD]
        witness = altered["changes"][0]["replay"]
        graph = witness["graphs"][0]
        provider = graph["providers"]["@workspace/card/panel"]
        if field == "digest":
            receipt["worker_sha256"] = "0" * 64
        elif field == "source":
            provider["source"] = "src/fake.tsx"
        elif field == "module":
            graph["modules"][0]["sha256"] = "0" * 64
        elif field == "reach":
            graph["modules"].pop()
        elif field == "package":
            del graph["providers"]["@workspace/card/panel"]
        elif field == "order":
            receipt["linker"]["order"] = [0, 1, 0, 1]
        elif field == "budget":
            receipt["linker"]["attempted"] = 1
        elif field == "observations":
            receipt["linker"]["failed_batches"] = receipt["linker"]["batches"]
        elif field == "path":
            graph["modules"][1]["path"] = "../outside.js"
        elif field == "html":
            witness["html"][1] = witness["html"][0]
        elif field == "edge":
            provider["requests"].append("unbound")
        elif field == "audit":
            receipt["linker"]["audited"][2] = False
        elif field == "node":
            receipt["node"] = "other"
        elif field == "shape":
            del witness["declarations"]
        receipt["witnesses_sha256"] = digest(altered["changes"])
        try:
            verify_results(altered, 1)
        except (ValidationError, ValueError):
            continue
        raise RuntimeError(f"Accepted altered linked render evidence for {field}")


def rejected(side):
    role = 'aria-live="polite"' if side else 'role="status"'
    dep = 'import {pick} from "./provider";'
    result = {
        "apps/web/provider.ts": 'export function pick(){return ' + str(side) + '}',
        "apps/web/cycle.ts": 'import {v} from "./tdz"; export const read=v;',
        "apps/web/tdz.tsx": 'import {read} from "./cycle";export const v=1;'
                            'export function View(){return <div ' + role + '>{read}</div>}',
        "apps/web/coercion.tsx": 'import "./provider";function observe(){const p=/z/;'
                                 'Object.defineProperty(p,"exec",{get(){throw 2}});'
                                 'try{p.test({toString(){throw 1}})}catch(e){return e===2}}'
                                 'export function View(){return observe()?<div ' + role + '>{1}</div>:<p>Same</p>}',
        "apps/web/conflicting.tsx": 'import {hidden} from "./join";'
                                    'export function X(){return <p ' + role + '>{hidden}</p>}',
        "apps/web/unknown.tsx": 'import {x} from "missing";export function X(){return <p ' + role + '>{x}</p>}',
        "apps/web/absent.tsx": 'import {x} from "./provider";export function X(){return <p ' + role + '>{x}</p>}',
        "apps/web/provider-only.tsx": dep + 'export function View(){return false?<span ' + role + '/>:<p>{pick()}</p>}',
        "apps/web/provider-too.tsx": dep + 'export function View(){return <p ' + role + '>{pick()}</p>}',
        "apps/web/badpackage.tsx": 'import {Panel} from "@workspace/card/unbound";'
                                   'export function View(){return <p ' + role + '><Panel/></p>}',
    }
    for key, code in {
        "throw": 'throw 1;',
        "random": 'Math.random();',
        "indirect": 'const {random:r}=Math;try{r()}catch{}',
        "source": 'try{pick["to"+"String"]()}catch{}',
        "dynamic": 'import("./provider");',
        "deferred": 'Promise.resolve().then(()=>pick());',
        "await": 'await pick();',
        "date": 'Date.now();',
        "coerce": 'import "./provider";const t=RegExp.prototype.test;try{Reflect.apply(t,/z/,[{}])}catch{}',
    }.items():
        result["apps/web/" + key + ".tsx"] = dep + code + 'export function View(){return <p ' + role + '/>}'
    return result


def check_linked_renders(cli, folder):
    source = Path(__file__).resolve().parents[2] / "parity-core/proofs/LinkedRender.lean"
    proof = source.read_bytes()
    if hashlib.sha256(proof).hexdigest() != "919cdc1d8142bb30642456dd44344e719fe41a3ca7092bf60cd603bbf32be290":
        raise ValueError("Unexpected linked render proof")
    lean = subprocess.run(["lean", "-M2048", "-T200000", "--stdin"], input=proof, capture_output=True,
                          check=True, timeout=20)
    names = ("sameProviders", "crossed", "providerOnly", "failedAudit",
             "prefixByte", "earlierBytes", "uniqueOffset", "crossedAt")
    if lean.stderr or lean.stdout.decode().splitlines() != [
            f"'Parity.LinkedRender.{name}' does not depend on any axioms" for name in names]:
        raise ValueError("Unapproved linked render proof dependencies")
    repo = folder / "linked-graphs"
    repo.mkdir()
    git(repo, "init", "-q")
    a, b = [snapshot(repo, fixture(i)) for i in range(2)]
    for direction, pair in enumerate(((a, b), (b, a))):
        output = folder / ("linked-report" + str(direction))
        summary = gate(cli, repo, *pair, output)
        report = json.loads((output / "runtime.json").read_bytes())
        if summary["exit"] != 1 or summary["coverage"]["different"] != 2 or summary["coverage"]["unresolved"]:
            raise RuntimeError((summary, report.get(METHOD), report["coverage"]))
        first, second = report["changes"]
        if first["method"] != METHOD or second["method"] != METHOD:
            raise RuntimeError(report["coverage"])
        tags = ['role="status"', 'aria-live="polite"'][::1 if not direction else -1]
        if (first["replay"]["props"] != {"strings": {"title": "a"}}
                or first["replay"]["html"] != [f"<div {tag}><b>a</b>🍎1</div>" for tag in tags]
                or second["replay"]["html"] != [f"<p {tag}>value=1</p>" for tag in tags]):
            raise RuntimeError(first["replay"])
        if direction == 0:
            native_check(folder, report)
        tamper(report)
    a, b = [snapshot(repo, fixture(1) | rejected(i)) for i in range(2)]
    proc = subprocess.run([cli, "emission", "--runtime", "--against", a, "--candidate", b, "--root", "apps/web"],
                          cwd=repo, capture_output=True, timeout=60)
    report = json.loads(proc.stdout)
    verify_results(report, proc.returncode)
    if proc.returncode != 2 or any(r["method"] == METHOD for r in report["changes"]):
        raise RuntimeError([(r["runtime_path"], r["method"]) for r in report["changes"]])
    if report[METHOD]["linker"]["failed_batches"] or report[METHOD]["linker"]["attempted"] < 6:
        raise RuntimeError(report[METHOD])
    print("Checked linked JSX, star resolution, live cells, cyclic initialization, crossed providers, forbidden accesses and 14 evidence mutations")
