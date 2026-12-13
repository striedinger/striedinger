from copy import deepcopy
import itertools
import json
import subprocess


def check_resources(cli, roots, runtime, result):
    code = """
import {useRef,useEffect,useState} from 'react';
import {release} from './release';
export function Panel(){
  const shown=useRef(false);
  const held=useRef(null);
  const serial=useRef(0);
  const [value,commit]=useState(null);
  useEffect(function show(){
    shown.current=true;
    return function remove(){
      shown.current=false;
      release([held.current]);
      held.current=null;
      commit(null);
    };
  },[]);
  CLEAR_FUNCTION
  async function begin(){
    try{
      const opened=await load();
      if(!shown.current){release([opened]);return;}
      held.current=opened;
      commit(opened);
    }catch{clear();}
  }
  return <button onClick={begin}>{value?"active":"open"}</button>;
}
"""
    clear = """function clear(){
    release([held.current]);
    held.current=null;
    commit(null);
  }"""
    latest = code.replace("CLEAR_FUNCTION","").replace("    try{", """
    release([held.current]);
    held.current=null;
    serial.current+=1;
    const id=serial.current;
    try{""").replace("if(!shown.current)", "if(!shown.current || id!==serial.current)")
    latest = latest.replace("catch{clear();}", "catch{if(id!==serial.current)return;commit(null);}")
    code = code.replace("CLEAR_FUNCTION",clear)
    for root in roots:
        (root / "release.ts").write_text("""
export function release(streams) {
  for (const stream of streams) {
    for (const track of stream?.getTracks() ?? []) track.stop();
  }
}
""")
    for source, complete in [(code, False), (latest, True)]:
        for root in roots:
            (root / "panel.tsx").write_text(source)
            subprocess.run(["pnpm", "exec", "tsc", "-p", root.parent / "config.json"], check=True, timeout=30)
        proc = subprocess.run([cli, "emission", "--runtime", *roots], capture_output=True, timeout=45)
        report = json.loads(proc.stdout)
        runtime.validate(report)
        section = report["resource_checks"]
        if section["status"] != "INCONCLUSIVE" or section["rule"]["checked_in_this_run"]:
            raise RuntimeError(section)
        pair, = section["pairs"]
        first = None if complete else 15
        if pair["first_difference"] is not None or pair["first_incomplete"] != [first, first]:
            raise RuntimeError(pair)
        replay(roots[0].parent / "out", pair["schedules"])
        check_proof(cli, roots[0].parent, pair["certificate"], complete, result)
    print("Checked 56 resource schedules in React DOM and bounded Lean proofs including shared missed stops")


def check_proof(cli, folder, cert, complete, schema):
    path = folder / "resources.json"
    other = deepcopy(cert)
    other["models"][1]["traversal"] = "first"
    altered = dict(cert, complete=[not complete, not complete])
    for test in (cert, other, altered):
        path.write_text(json.dumps(test))
        proc = subprocess.run([cli, "verify-proof", path, "--resource"], capture_output=True, timeout=30)
        report = json.loads(proc.stdout)
        schema.validate(report)
        if proc.returncode != 2 or "proof_checking_ms" not in report:
            raise RuntimeError(report)
        if test is cert:
            proof, = report["proof_artifacts"]
            if (report["status"] != "BOUNDED_EQUIVALENT" or proof["axioms"]
                    or report["release_complete"] != [complete, complete]
                    or schema.is_valid(dict(report, status="PROVEN_EQUIVALENT"))):
                raise RuntimeError(report)
        elif report["status"] != "INCONCLUSIVE" or report["proof_artifacts"]:
            raise RuntimeError(report)


def replay(folder, schedules):
    def inputs(row):
        return tuple(row["grants"]), tuple(row["order"]), row["leave_after"]

    expected = {(g, order, leave) for n in (1, 2) for g in itertools.product((True, False), repeat=n)
                for order in itertools.permutations(range(n)) for leave in range(n + 1)}
    if len(schedules) != 28 or {inputs(row) for row in schedules} != expected:
        raise RuntimeError("missing resource schedules")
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
const click=async i=>act(async()=>{document.querySelectorAll("button")[i].click()});
let queue=[];
function load(){return new Promise((resolve,reject)=>queue.push({resolve,reject}))}
(async()=>{
  for(const [key,s] of schedules.entries()){
    queue=[];
    const stops=[];
    await act(async()=>root.render(createElement(Page,{key})));
    await click(1);
    for(const grant of s.grants)await click(2);
    let step=0;
    for(let i=0;i<=s.order.length;i++){
      if(i===s.leave_after){await click(0);step++}
      if(i===s.order.length)break;
      const id=s.order[i];
      const resource={getTracks:()=>[0,1].map(track=>({stop(){stops.push([step,id,track])}}))};
      await act(async()=>s.grants[id]?queue[id].resolve(resource):queue[id].reject(new Error()));
      step++;
    }
    console.log(JSON.stringify(stops));
  }
  await act(async()=>root.unmount());
  win.close();
})().catch(e=>{console.error(e);process.exitCode=1});
"""
    source = '"use strict";\nconst schedules=' + json.dumps(schedules) + ";\n" + code + "\n" + driver
    proc = subprocess.run(["node", "-"], text=True, input=source, capture_output=True, timeout=20, check=True)
    observed = [json.loads(line) for line in proc.stdout.splitlines()]
    if proc.stderr or observed != [s["traces"][0]["stops"] for s in schedules]:
        raise RuntimeError((proc.stderr, observed))
