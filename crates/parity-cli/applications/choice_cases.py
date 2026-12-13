from copy import deepcopy
import hashlib
import json
import subprocess


def check_choices(cli, folder, runtime, emission, result):
    roots = [folder / "choices" / side / "source" for side in ("before", "after")]
    for i, root in enumerate(roots):
        root.mkdir(parents=True)
        control = """
export function Tabs({options, value, onChange}) {
  return <div>{options.map(function item(option) {
    const selected = option.value === value;
    return <button key={option.value} aria-pressed={selected} onClick={function choose() {
      if (!selected) onChange(option.value);
    }}>{option.value}</button>;
  })}</div>;
}
"""
        if i:
            control = control.replace("=== value", "!== value").replace("if (!selected)", "if (selected)")
            control = control.replace("aria-pressed={selected}", "aria-pressed={!selected}")
        (root / "tabs.tsx").write_text(control)
        page = """
import {useState} from "react";
import {Tabs} from "./tabs";
export function Stable() {
  const [current, update] = useState("one");
  return <Tabs value={current} options={[{value:"one"},{value:"two"}]} onChange={update}/>;
}
export function Changed() {
  const [current, update] = useState("first");
  return <Tabs value={current} options={[{value:"first"},{value:"second"}]} onChange={update}/>;
}
"""
        (root / "page.tsx").write_text(page.replace("first", "third") if i else page)
        config = root.parent / "config.json"
        config.write_text(json.dumps(dict(files=["source/tabs.tsx", "source/page.tsx"],
                                           compilerOptions=emission["properties"]["compiler"]["const"]["options"])))
        subprocess.run(["pnpm", "exec", "tsc", "--project", config], check=True, timeout=30)
    run = subprocess.run([cli, "emission", "--runtime", *roots], capture_output=True, timeout=45)
    report = json.loads(run.stdout)
    runtime.validate(report)
    section = report["choice_checks"]
    analysis = section["analysis"]
    if (run.returncode != 2 or report["status"] != "UNSUPPORTED" or section["status"] != "INCONCLUSIVE"
            or analysis["truncated"] or analysis["skipped"] or len(analysis["pairs"]) != 2):
        raise RuntimeError(section)
    rows = {pair["caller"]["export"]: pair for pair in analysis["pairs"]}
    closed = rows["Stable"]["comparison"]
    change = rows["Changed"]["comparison"]
    if (closed["outcome"] != {"kind": "closed", "relation": [[0, 0], [1, 1]]}
            or change["outcome"]["clicks"] != [1, 0] or change["outcome"]["last_notice"] != [0, 2]):
        raise RuntimeError(rows)
    for i, root in enumerate(roots):
        files = [rows["Stable"]["control"], rows["Stable"]["caller"], rows["Changed"]["caller"]]
        code = []
        for source in files:
            data = (root.parent / "out" / source["path"]).read_bytes()
            if hashlib.sha256(data).hexdigest() != source["sha256"][i]:
                raise RuntimeError(source)
            code.append(data[slice(*source["sites"][i]["declaration"])].decode())
        replay(code, change, i)
    check_certificate(cli, folder, closed, change, result)
    for bad in [dict(section, status="PROVEN_EQUIVALENT"),
                dict(section, rule=dict(section["rule"], checked_in_this_run=True))]:
        if runtime.is_valid(dict(report, choice_checks=bad)):
            raise RuntimeError("overstated choice evidence")
    print("Checked choice traces, two-click witness, React DOM replay and Lean relation integrity")


def replay(code, change, side):
    driver = """
const peers = require("node:module").createRequire(require.resolve("@testing-library/react"));
const win = new (require("jsdom").JSDOM)("<main></main>").window;
globalThis.window = win;
globalThis.document = win.document;
const {createRoot} = peers("react-dom/client");
const {flushSync} = peers("react-dom");
const {jsx:_jsx,jsxs:_jsxs} = peers("react/jsx-runtime");
const {useState:state,createElement} = peers("react");
let notices=[];
function useState(initial) {
  const [value, update] = state(initial);
  return [value, next => {notices.push(next); update(next)}];
}
const main=document.querySelector("main");
const root=createRoot(main);
for(const Component of [Stable, Changed]){
  flushSync(()=>root.render(createElement(Component)));
  for(const action of [0,1,0]){
    notices=[];
    flushSync(()=>main.querySelectorAll("button")[action].click());
    console.log(JSON.stringify([notices,Array.from(main.querySelectorAll("button"),b=>b.getAttribute("aria-pressed")==="true")]));
  }
}
root.unmount();
win.close();
"""
    text = '"use strict";\n' + "\n".join(code) + driver
    output = subprocess.check_output(["node", "-"], text=True, input=text, timeout=15)
    logs = [json.loads(line) for line in output.splitlines()]
    for start, values in [(0, ["one", "two"]), (3, [["first", "second"], ["third", "second"]][side])]:
        if logs[start:start+3] != [[[], [True, False]], [[values[1]], [False, True]], [[values[0]], [True, False]]]:
            raise RuntimeError(logs)
    witness = change["outcome"]
    if logs[-1] != [[change["labels"][witness["last_notice"][side]]], witness["pressed"][side]]:
        raise RuntimeError(witness)


def check_certificate(cli, folder, closed, changed, schema):
    cert = folder / "choice.json"
    script = folder / "choice.lean"

    def verify(model, *flags):
        cert.write_text(json.dumps(model))
        proc = subprocess.run([cli, "verify-proof", cert, "--choice", *flags], capture_output=True, timeout=30)
        report = json.loads(proc.stdout)
        schema.validate(report)
        return proc.returncode, report

    status, proof = verify(closed, "--emit-lean", script)
    artifact, = proof["proof_artifacts"]
    if (status != 0 or proof["status"] != "PROVEN_EQUIVALENT" or artifact["axioms"]
            or artifact["theorem"] != "Parity.Choices.instanceTraces"
            or artifact["script_sha256"] != hashlib.sha256(script.read_bytes()).hexdigest()
            or artifact["sha256"] != hashlib.sha256(cert.read_bytes()).hexdigest()):
        raise RuntimeError(proof)
    missing = deepcopy(closed)
    missing["outcome"]["relation"].pop()
    edited = deepcopy(closed)
    edited["machines"][1]["notify_eq"] = True
    for invalid in [changed, missing, edited, dict(closed, sorry=True)]:
        status, report = verify(invalid)
        if status != 2 or report["status"] != "INCONCLUSIVE" or report["proof_artifacts"]:
            raise RuntimeError(report)
        if invalid in [missing, edited] and "proof_checking_ms" not in report:
            raise RuntimeError("expected Lean rejection")
