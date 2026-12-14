from copy import deepcopy
import hashlib
import json
import os
from pathlib import Path
import subprocess

from jsonschema import ValidationError

from pr_gate import verify_results


PROOF = Path(__file__).resolve().parents[2] / "parity-core/proofs/StaticRender.lean"
PIN = "d2dfa19515ad48fe99459e062eb2b9ed3691b653492fdcd6a32083f75fcb5d62"
DRIVER = """
const {SourceTextModule, SyntheticModule} = require("node:vm");
const peers = require("node:module").createRequire(require.resolve("@testing-library/react"));
const react = peers("react");
const {renderToStaticMarkup} = peers("react-dom/server");
const sources = JSON.parse(require("node:fs").readFileSync(0, "utf8"));
const cache = new Map();
function resolve(name) {
  if (name !== "react" && name !== "react/jsx-runtime") throw new Error(name);
  if (!cache.has(name)) {
    const runtime = peers(name);
    const keys = Object.keys(runtime);
    cache.set(name, new SyntheticModule(keys, function(){
      for (const k of keys) this.setExport(k, runtime[k]);
    }));
  }
  return cache.get(name);
}
async function check(){
  const html = [];
  for(const {code, name, props} of sources) {
    const target = new SourceTextModule(code);
    await target.link(resolve);
    await target.evaluate();
    html.push(renderToStaticMarkup(react.createElement(target.namespace[name],props)));
  }
  console.log(JSON.stringify(html));
}
check().catch(e=>{console.error(e);process.exitCode=1});
"""


def check_fixture_markup(report, roots, expected):
    verify_results(report, 2 if report["coverage"]["unresolved"] else 1)
    rows = [row for row in report["changes"] if row["method"] == "static_render_replay"]
    if len(rows) != expected or report["static_render_replay"]["confirmed_exports"] != expected:
        raise RuntimeError(report["coverage"])
    inputs, results = [], []
    for row in rows:
        witness = row["replay"]
        for i, root in enumerate(roots):
            raw = (root.parent / "out" / row["runtime_path"]).read_bytes()
            if hashlib.sha256(raw).hexdigest() != row["emitted_sha256"][i]:
                raise RuntimeError("Different TypeScript output")
            body = raw[slice(*witness["declarations"][i])].decode()
            if not body.startswith("function " + witness["export"] + "("):
                raise RuntimeError("Invalid declaration extent")
            inputs.append(dict(code=raw.decode(), name=witness["export"], props=witness["props"]))
            results.append(witness["html"][i])
    output = subprocess.check_output(["node", "--experimental-vm-modules", "--disable-warning=ExperimentalWarning",
                                      "-e", DRIVER], input=json.dumps(inputs), text=True, timeout=20,
                                     env={"PATH": os.environ["PATH"], "NODE_ENV": "production"})
    if json.loads(output) != results:
        raise RuntimeError("Different React DOM output on native Node")


def compile_fixtures(roots, emission):
    for root in roots:
        cfg = root.parent / "config.json"
        cfg.write_text(json.dumps(dict(files=sorted(f"{root.name}/{f.name}" for f in root.glob("*.tsx")),
                                       compilerOptions=emission["properties"]["compiler"]["const"]["options"])))
        subprocess.run(["pnpm", "exec", "tsc", "-p", cfg], check=True, timeout=30)


def check_rule():
    raw = PROOF.read_bytes()
    if hashlib.sha256(raw).hexdigest() != PIN:
        raise ValueError("Static render model changed")
    result = subprocess.run(["lean", "-M2048", "-T200000", "--stdin"], input=raw,
                            capture_output=True, check=True, timeout=20)
    expected = [f"'Parity.StaticRender.{name}' does not depend on any axioms"
                for name in ("blockedLeft", "stable", "distinguished", "shorter")]
    if result.stderr or result.stdout.decode().splitlines() != expected:
        raise ValueError("Unreviewed static render proof dependencies")


def tamper(report):
    for key in ("html", "byte", "extra", "digest", "declaration", "policy", "worker", "pin", "rule", "count", "order"):
        altered = deepcopy(report)
        row = altered["changes"][0]
        witness = row["replay"]
        receipt = altered["static_render_replay"]
        if key == "html":
            witness["html"][0] = witness["html"][1]
        elif key == "byte":
            witness["first_different_byte"] += 1
        elif key == "extra":
            witness["props"]["extra"] = {"name": "b"}
        elif key == "digest":
            row["emitted_sha256"][0] = "0" * 64
        elif key == "declaration":
            witness["declarations"][0].reverse()
        elif key == "policy":
            altered["semantic_model"] = "isolated-esm-regexp-v1"
        elif key == "worker":
            receipt["worker_sha256"] = "0" * 64
        elif key == "pin":
            receipt["renderer"]["packages_sha256"][1] = "0" * 64
        elif key == "rule":
            receipt["renderer"]["abstract_rule"]["checked_during_emission"] = True
        elif key == "count":
            receipt["confirmed_exports"] -= 1
        elif key == "order":
            receipt["renderer"]["order"][1] = 0
        encoded = json.dumps(altered["changes"], ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode()
        receipt["witnesses_sha256"] = hashlib.sha256(encoded).hexdigest()
        try:
            verify_results(altered, 1)
        except ValueError:
            continue
        except ValidationError:
            continue
        raise RuntimeError(f"Accepted altered static markup evidence {key}")


def check_static_renders(cli, folder, emission):
    check_rule()
    prefix = 'import {useEffect as effect, useState, useRef} from "react";'
    fixtures = {
        "unicode": 'export function Text(){return <div title="x&amp;y">🍏</div>}',
        "events": 'export function Click(){return <button onClick={()=>{throw 1}}>before</button>}',
        "hooks": prefix + 'export function Hooks({info:q}){const [v,set]=useState(2);const ref=useRef(null);'
                 'effect(()=>{throw 1},[q.id]);return <span ref={ref} title={q.id}>{v}before</span>}',
        "escaped": 'export function Escaped(){return <p title={"<&"}>{"a<b"}before</p>}',
        "mapped": 'const xs=[1,2];export function List(){return <ul>{xs.map(function item(x){'
                  'return <li key={x}>before{x}</li>})}</ul>}',
        "helpers": 'function f(v){const n=Math.floor(v);return String(n).padStart(3,"0")}'
                   'export function Clock(){return <time>{f(4)}before</time>}',
        "empty": 'export function Empty(){return true ? null : <span/>}',
        "multi": 'export function A(){return <p>same</p>}export function B(){return <p>before</p>}',
    }
    stops = {
        "random": 'export function Random(){return <p>{Math.random()}before</p>}',
        "inactive": 'export function Hidden({show}){return show?<p>before</p>:<p/>}',
        "handler": 'export function Button(){return <button onClick={()=>"before"}/>}',
        "effect": prefix + 'export function View(){effect(()=>{throw "before"},[]);return <div/>}',
        "failure": 'export function Failure(){return <img>before</img>}',
        "clock": 'export function Now(){return <p>{Date.now()}before</p>}',
        "dependency": 'import {x} from "missing";export function View(){return <div>before{x}</div>}',
        "custom": 'export function Custom(){return <other-element>before</other-element>}',
        "budget": 'export function Huge(){return <p>before' + "x" * 8192 + '</p>}',
        "nul": r'export function Nul(){return <p>{"before\0"}</p>}',
        "surrogate": r'export function Lone(){return <p>{"before\uD800"}</p>}',
        "throw": 'export function Gone(){return <p>{unknown()}before</p>}',
        "global": 'globalThis.x=1;export function View(){return <p>before</p>}',
    }

    def roots(name, entries):
        dirs = [folder / "server" / name / side / "source" for side in ("left", "right")]
        for side, root in enumerate(dirs):
            root.mkdir(parents=True)
            for k, code in entries.items():
                after = code.replace("before", "after").replace("🍏", "🍎").replace("true ?", "false ?")
                (root / f"{k}.tsx").write_text(after if side else code)
        return dirs

    def run(dirs, expected, *flags):
        result = subprocess.run([cli, "emission", "--runtime", *flags, *dirs], capture_output=True, timeout=30)
        report = json.loads(result.stdout)
        verify_results(report, result.returncode)
        if result.returncode != expected:
            raise RuntimeError((result.returncode, report["coverage"], [(r["runtime_path"], r["method"]) for r in report["changes"]]))
        return report

    dirs = roots("positive", fixtures)
    compile_fixtures(dirs, emission)
    reports = []
    for pair in (dirs, dirs[::-1]):
        report = run(pair, 1)
        if report["evidence_kind"] != "runtime_static_render_replay":
            raise RuntimeError("Missing static render receipt")
        check_fixture_markup(report, pair, len(fixtures))
        tamper(report)
        reports.append(report)
    for left, right in zip(*(report["changes"] for report in reports), strict=True):
        a, b = left["replay"], right["replay"]
        if (a["export"] != b["export"] or a["props"] != b["props"] or a["html"] != b["html"][::-1]
                or a["first_different_byte"] != b["first_different_byte"]):
            raise RuntimeError("Server render is not reversible")
    if "static_render_replay" in run(dirs, 2, "--assume-regexp-intrinsics"):
        raise RuntimeError("Static rendering escaped the default policy")
    blocked = run(roots("stops", stops), 2)
    if blocked["coverage"]["unresolved"] != len(stops) or blocked["coverage"]["different"]:
        raise RuntimeError([(r["runtime_path"], r["method"]) for r in blocked["changes"]])
    print("Checked React server rendering on Node, UTF-8, hooks, escaped markup, negative controls, Lean and tampering")
