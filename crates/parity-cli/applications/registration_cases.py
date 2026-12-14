import hashlib
import json
import subprocess


SETTLE = """export async function settle(p, consume, fail) {
    let value;
    try { value = await p; }
    catch (e) { if (!fail) throw e; fail(e); return; }
    await consume(value);
}"""
LOAD = 'export function load(){return import("./panel.mjs")}'
PANEL = 'if(globalThis.broken)throw globalThis.reason; export const label="東京";'
DIRECT = """import {load} from "./load.mjs";
export function prepare(ready, log) {
    if(ready) return;
    load().then(function shown(m){log(m.label);return undefined;},function failed(e){log(e);return;});
}"""
WRAPPED = """import {load} from "./load.mjs";
import {settle} from "./settle.mjs";
export function prepare(ready, log) {
    if(ready) return;
    void settle(load(),function shown(m){log(m.label);},function failed(e){log(e);});
}"""
DRIVER = """import {prepare} from "./view.mjs";
import {settle} from "./settle.mjs";
globalThis.reason={};
globalThis.broken=process.argv[2]==="failure";
const trace=[];
await new Promise(resolve=>{
    function log(x){trace.push(x===reason?"rejected":x);resolve()}
    prepare(true,log);
    prepare(false,log);
    trace.push("returned");
});
const done=()=>undefined;
const p=Promise.resolve();
p.then(done,done).then(()=>trace.push("direct"));
settle(p,done,done).then(()=>trace.push("wrapper"));
queueMicrotask(()=>queueMicrotask(()=>trace.push("checkpoint")));
await new Promise(resolve=>setTimeout(resolve,0));
console.log(JSON.stringify(trace));
"""


def check_registrations(cli, folder, validator, emission, proofs):
    roots = [folder / "registration" / str(i) / "source" for i in range(2)]
    for root, view in zip(roots, [DIRECT, WRAPPED]):
        root.mkdir(parents=True)
        sources = {"view": view, "load": LOAD, "panel": PANEL, "settle": SETTLE}
        for name, text in sources.items():
            (root / f"{name}.mts").write_text(text)
        config = root.parent / "tsconfig.json"
        config.write_text(json.dumps({"files": [f"source/{n}.mts" for n in sources],
                                      "compilerOptions": emission["properties"]["compiler"]["const"]["options"]}))
        subprocess.run(["pnpm", "exec", "tsc", "-p", config], check=True, timeout=60)
        out = root.parent / "out"
        (out / "run.mjs").write_text(DRIVER)
        for engine in ("node", "bun"):
            for mode, value in [("success", "東京"), ("failure", "rejected")]:
                actual = json.loads(subprocess.check_output([engine, "run.mjs", mode], cwd=out, timeout=15))
                if actual != ["returned", value, "direct", "checkpoint", "wrapper"]:
                    raise RuntimeError(actual)

    proof = folder / "registration.lean"

    def run(action, status):
        proc = subprocess.run([cli, "prove-registrations", action, proof, *roots], capture_output=True, timeout=90)
        result = json.loads(proc.stdout)
        proofs.validate(result)
        if (result["status"] != status or proc.returncode != (0 if status == "PROVEN_EQUIVALENT" else 2)
                or result["application_status"] != "NOT_EQUIVALENT"):
            raise RuntimeError(result)
        return result

    proc = subprocess.run([cli, "emission", "--runtime", *roots], capture_output=True, timeout=90)
    report = json.loads(proc.stdout)
    validator.validate(report)
    if (proc.returncode != 1 or report["evidence_kind"] != "runtime_loading_replay"
            or report["changes"][0]["replay"]["denied"] != "./settle.mjs"):
        raise RuntimeError("Expected a static loading witness independent of registration evidence")
    match, = report["registration_checks"]["analysis"]["matches"]
    for i, side in enumerate(match["path"]["sides"]):
        data = (roots[i].parent / "out/view.mjs").read_bytes()
        if (not data[slice(*side["function"])].startswith(b"function prepare")
                or data[slice(*match["pending"][i])] != b"load()"
                or not data[slice(*match["callbacks"][i][1])].startswith(b"function failed")
                or side["dynamic_target"] != "panel.mjs"):
            raise RuntimeError(side)
    generated = run("--emit-lean", "PROVEN_EQUIVALENT")
    checked = run("--check-lean", "PROVEN_EQUIVALENT")
    data = proof.read_bytes()
    if (checked["binding"] != generated["binding"] or checked["proof_artifact"]["sha256"] != hashlib.sha256(data).hexdigest()
            or checked["binding"]["registration_checks"]["analysis"]["matches"] != [match]):
        raise RuntimeError("Invalid registration binding")
    proof.write_bytes(data + b"\n#eval 1\n")
    run("--check-lean", "INCONCLUSIVE")
    proof.write_bytes(data)
    for root in roots:
        (root / "panel.mts").write_text(PANEL.replace("東京", "Tokyo"))
    run("--check-lean", "INCONCLUSIVE")
    for original, replacement in [("void settle", "return settle"), ("log(e)", "log(null)"), ("if(ready)", "if(!ready)")]:
        (roots[1] / "view.mts").write_text(WRAPPED.replace(original, replacement))
        run("--check-lean", "UNSUPPORTED")
    (roots[1] / "view.mts").write_text(WRAPPED)
    for root in roots:
        (root / "load.mts").write_text("export function load(){return {then(callback){callback({label:1})}}}")
    run("--check-lean", "UNSUPPORTED")
    print("Checked native registration proofs, dynamic import outcomes and observed settlement order on Node and Bun")
