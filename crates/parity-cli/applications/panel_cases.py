import json
import subprocess
from resource_cases import check_resources


def check_panels(cli, folder, runtime, emission, schema):
    roots = [folder / "panels" / side / "source" for side in ("before", "after")]
    for i, root in enumerate(roots):
        root.mkdir(parents=True)
        (root / "options.tsx").write_text("""
export function Options({options,value,onChange}) {
  return <div>{options.map(function item(option) {
    const selected=option.value===value;
    return <button key={option.value} aria-pressed={selected} onClick={function choose(){
      if (!selected) onChange(option.value);
    }}>{option.value}</button>;
  })}</div>;
}
""")
        (root / "page.tsx").write_text("""
import {useState} from "react";
import {Options} from "./options";
import {Panel} from "./panel";
export function Page() {
  const [value,set]=useState("home");
  return <main>
    <Options value={value} onChange={set} options={[{value:"home"},{value:"detail"}]} />
    {value==="detail"?<Panel/>:null}
  </main>;
}
""")
        (root / "release.ts").write_text("export function release(items){trace.push(['release',...items])}")
        panel = """
import {useState, useEffect, useRef} from "react";
import {release} from "./release";
export function Panel() {
  const active=useRef(false);
  const current=useRef(null);
  const serial=useRef(0);
  const [data,set]=useState(null);
  useEffect(function mount(){
    active.current=true;
    return function cleanup(){active.current=false;};
  },[]);
  async function start(){
    const own=++serial.current;
    try {
      const value=await load();
      if (!active.current || own!==serial.current) {release([value]);return;}
      current.current=value;
      set(value);
      trace.push(["retained",value]);
    } catch (error) { trace.push(["error",String(error)]); }
  }
  return <button onClick={start}>{data || "open"}</button>;
}
"""
        (root / "panel.tsx").write_text(panel.replace("active.current=false;", "active.current=true;") if i else panel)
        cfg = root.parent / "config.json"
        files = sorted("source/" + f.name for f in root.iterdir())
        cfg.write_text(json.dumps(dict(files=files, compilerOptions=emission["properties"]["compiler"]["const"]["options"])))
        subprocess.run(["pnpm", "exec", "tsc", "-p", cfg], check=True, timeout=30)
    proc = subprocess.run([cli, "emission", "--runtime", *roots], capture_output=True, timeout=45)
    report = json.loads(proc.stdout)
    runtime.validate(report)
    section = report["panel_checks"]
    if proc.returncode != 2 or report["status"] != "UNSUPPORTED" or section["status"] != "INCONCLUSIVE":
        raise RuntimeError(section)
    pair, = section["analysis"]["pairs"]
    schedules = pair["presence"]["schedules"]
    cases = pair["pending"]["outcomes"]
    if (len(cases) != 6 or [s["clicks"] for s in schedules] != [[1], [1, 0], [1, 0, 1]]
            or [row["early_return"] for row in cases] != [[True, True], [False, False], [True, True],
                                                          [True, False], [True, True], [True, False]]):
        raise RuntimeError(pair)
    for i, root in enumerate(roots):
        replay(root.parent / "out", schedules, cases, i)
    if runtime.is_valid(dict(report, panel_checks=dict(section, status="PROVEN_EQUIVALENT"))):
        raise RuntimeError("overstated panel evidence")
    verify_models(cli, folder, pair["certificate"], schema)
    check_resources(cli, roots, runtime, schema)
    print("Checked delayed fulfillment, replaced requests and old refs after remount against React DOM")


def replay(folder, schedules, cases, side):
    code = "\n".join(line.replace("export function ", "function ")
                     for name in ("options", "page", "release", "panel")
                     for line in (folder / (name + ".js")).read_text().splitlines()
                     if not line.startswith("import "))
    driver = """
const peers=require("node:module").createRequire(require.resolve("@testing-library/react"));
const win=new (require("jsdom").JSDOM)("<div></div>").window;
globalThis.window=win;
globalThis.document=win.document;
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const {createRoot}=peers("react-dom/client");
const {jsx:_jsx,jsxs:_jsxs}=peers("react/jsx-runtime");
const {createElement,useState,useEffect,useRef,act}=peers("react");
const root=createRoot(document.querySelector("div"));
let trace=[],queue=[];
function load(){return new Promise(resolve=>queue.push(resolve))}
const click=async i=>act(async()=>{document.querySelectorAll("button")[i].click()});
(async()=>{
  for(const [key,test] of cases.entries()){
    trace=[];
    queue=[];
    const path=schedules[test.schedule];
    await act(async()=>root.render(createElement(Page,{key})));
    for(const [i,input] of path.clicks.entries()){
      await click(input);
      if(i+1===path.request_after){
        await click(2);
        if(!test.equal)await click(2);
      }
    }
    await act(async()=>queue[0]("resource"));
    console.log(JSON.stringify(trace));
  }
  await act(async()=>root.unmount());
  win.close();
})().catch(error=>{console.error(error);process.exitCode=1});
"""
    inputs = "const schedules=" + json.dumps(schedules) + ",cases=" + json.dumps(cases) + ";"
    source = '"use strict";\n' + inputs + "\n" + code + "\n" + driver
    proc = subprocess.run(["node", "-"], text=True, input=source, capture_output=True, timeout=20, check=True)
    actual = [json.loads(line) for line in proc.stdout.splitlines()]
    expected = [[["release" if row["early_return"][side] else "retained", "resource"]] for row in cases]
    if proc.stderr or actual != expected:
        raise RuntimeError((proc.stderr, actual, expected))


def verify_models(cli, folder, cert, schema):
    path = folder / "panel.json"

    def run(accepted):
        path.write_text(json.dumps(cert))
        proc = subprocess.run([cli, "verify-proof", path, "--panel"], capture_output=True, timeout=30)
        result = json.loads(proc.stdout)
        schema.validate(result)
        if accepted:
            proof, = result["proof_artifacts"]
            if (proc.returncode or proof["axioms"] or proof["theorem"] != "Parity.Panels.instanceTraces"
                    or result["status"] != "PROVEN_EQUIVALENT"):
                raise RuntimeError(result)
        elif (proc.returncode != 2 or result["status"] != "INCONCLUSIVE" or result["proof_artifacts"]
              or "proof_checking_ms" not in result):
            raise RuntimeError(result)

    run(False)
    right = cert["models"][1]
    right["handler"].update(setup=False, cleanup=True, branch_on=True)
    run(True)
    for model in cert["models"]:
        model["selects"].reverse()
    run(False)
