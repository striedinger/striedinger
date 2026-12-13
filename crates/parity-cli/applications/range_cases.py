import hashlib
import json
import subprocess
from pathlib import Path


def check_range_writes(cli, folder, validator, emission, result_schema):
    roots = [folder / "ranges" / side / "source" for side in ("original", "candidate")]
    for i, path in enumerate(roots):
        path.mkdir(parents=True)
        parent = '<div role="meter" aria-valuemin={0} aria-valuemax={10} aria-valuenow={4}><span ref={bar}/></div>'
        child = '<div><span ref={bar}/><meter min={0} max={10} value={4}/></div>'
        (path / "level.tsx").write_text("""
import {useEffect as register, useRef as cell} from "react";
export function Level({level}) {
  const bar = cell(null);
  register(function watch() {
    const node = bar.current;
    function draw() {
      node.parentElement?.setAttribute("aria-valuenow", String(level));
    }
    requestAnimationFrame(draw);
  }, [level]);
  return <div>📈""" + (child if i else parent) + """</div>;
}
""")
        cfg = path.parent / "config.json"
        cfg.write_text(json.dumps(dict(files=["source/level.tsx"],
                                       compilerOptions=emission["properties"]["compiler"]["const"]["options"])))
        subprocess.run(["pnpm", "exec", "tsc", "--project", cfg], check=True, timeout=30)
    proc = subprocess.run([cli, "emission", "--runtime", *roots], capture_output=True, timeout=60)
    report = json.loads(proc.stdout)
    validator.validate(report)
    evidence = report["range_writes"]
    pair, = evidence["pairs"]
    link = report["host_returns"]["pairs"][pair["return_pair"]]
    file = report["host_changes"]["files"][link["file"]]
    host = file["sites"][link["site"]]
    trace = pair["transition"]
    if (proc.returncode != 2 or report["status"] != "UNSUPPORTED" or evidence["status"] != "INCONCLUSIVE"
            or host["export"] != "Level" or trace["role"] != "meter" or trace["initial"] != 4 or trace["maximum"] != 10):
        raise RuntimeError(evidence)
    driver = """
const peers = require("node:module").createRequire(require.resolve("@testing-library/react"));
const {JSDOM} = require("jsdom");
const win = new JSDOM("<main></main>").window;
globalThis.window = win;
globalThis.document = win.document;
const {createRoot} = peers("react-dom/client");
const {flushSync} = peers("react-dom");
const {jsx:_jsx,jsxs:_jsxs} = peers("react/jsx-runtime");
const {useEffect:register,useRef:cell,createElement} = peers("react");
const {getByRole} = peers("@testing-library/dom");
const main = document.querySelector("main");
const root = createRoot(main);
const queue = [];
function requestAnimationFrame(f){queue.push(f)}
const read = () => {
  const el = getByRole(main, "meter");
  return el.localName === "meter" ? el.value : Number(el.getAttribute("aria-valuenow"));
};
for (const level of [0,10,7,4]) {
  flushSync(()=>root.render(createElement(Level,{level})));
  if(queue.length!==1)throw Error("frame registration");
  const before = read();
  queue.shift()();
  console.log(JSON.stringify([before,read()]));
}
root.unmount();
win.close();
"""
    for i, path in enumerate(roots):
        data = (path.parent / "out/level.js").read_bytes()
        site = trace["sites"][i]
        effect = site["effect"]
        if (hashlib.sha256(data).hexdigest() != file["emitted_sha256"][i]
                or effect["setup"] != link["renders"][i]["hooks"][1]["setup"]
                or data[slice(*effect["argument"])] != b"String(level)"
                or data[slice(*effect["frame"])] != b"requestAnimationFrame(draw)"
                or data[slice(*effect["capture"])] != b"const node = bar.current;"
                or site["owner"] != ("child" if i else "parent")):
            raise RuntimeError(site)
        code = data[slice(*host["declarations"][i])].decode()
        lines = subprocess.check_output(["node", "-"], input='"use strict";\n' + code + driver,
                                        text=True, timeout=15).splitlines()
        rows = [json.loads(line) for line in lines]
        if (rows != ([[4, 4]] * 4 if i else [[4, 0], [0, 10], [10, 7], [7, 4]])
                or [probe["observed"][i] for probe in trace["probes"]] != [r[1] for r in rows[:2]]):
            raise RuntimeError(rows)
    proof = Path(__file__).resolve().parents[2] / "parity-core/proofs/RangeWrite.lean"
    checked = json.loads(subprocess.check_output([cli, "verify-proof", proof], timeout=30))
    result_schema.validate(checked)
    artifact, = checked["proof_artifacts"]
    if (artifact["axioms"] or artifact["sha256"] != evidence["rule"]["sha256"]
            or artifact["theorem"] != evidence["rule"]["theorem"] or evidence["rule"]["checked_in_this_run"]):
        raise RuntimeError(artifact)
    for edit in [dict(evidence, status="NOT_EQUIVALENT"), dict(evidence, pairs=[]),
                 dict(evidence, rule=dict(evidence["rule"], checked_in_this_run=True)),
                 dict(evidence, pairs=[dict(pair, transition=dict(trace, sites=trace["sites"][:1] * 2))])]:
        if validator.is_valid(dict(report, range_writes=edit)):
            raise RuntimeError("Invalid range write evidence")
    print("Checked effect ref linkage, scheduled parent writes and meter values against React DOM and Lean")
