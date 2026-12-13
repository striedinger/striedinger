import hashlib
import json
import subprocess


HEADER = """import {lazy} from "react";
import {load} from "./load.mjs";
export const 名前="東京";
export const Dialog=lazy("""
DIRECT = HEADER + "function(){return load().then(function(m){return {default:m.Panel}})})"
ASYNC = HEADER + "async function(){const item=await load();return {default:item.Panel}})"
LOAD = 'export function load(){return import("./panel.mjs")}'
PANEL = 'if(globalThis.broken)throw globalThis.reason; export const Panel=globalThis.token;'
THENABLE = """export function load(){return {then(consume){
    globalThis.trace.push("then");
    return consume({Panel:globalThis.token});
}}}"""
DRIVER = """import {Dialog} from "./view.mjs";
globalThis.reason={};
globalThis.token={};
globalThis.broken=process.argv[2]==="failure";
globalThis.trace=[];
const result=Dialog();
trace.push(result instanceof Promise ? "promise" : "sync");
queueMicrotask(()=>trace.push("checkpoint"));
try {
    const record=await result;
    if(record.default!==token || Reflect.ownKeys(record).join()!=="default")throw Error("wrong record");
    trace.push("fulfilled");
} catch(e) {
    if(e!==reason)throw e;
    trace.push("rejected");
}
console.log(JSON.stringify(trace));
"""


def exercise(root, index, emission):
    config = root.parent / "tsconfig.json"
    config.write_text(json.dumps({"include": ["source/*.mts"],
                                  "compilerOptions": emission["properties"]["compiler"]["const"]["options"]}))
    subprocess.run(["pnpm", "exec", "tsc", "-p", config], check=True, timeout=60)
    out = root.parent / "out"
    react = out / "node_modules/react"
    react.mkdir(parents=True)
    (react / "package.json").write_text('{"type":"module","exports":"./index.js"}')
    (react / "index.js").write_text("export function lazy(loader){return loader}")
    (out / "run.mjs").write_text(DRIVER)

    def expect(mode, expected):
        for engine in ("node", "bun"):
            actual = json.loads(subprocess.check_output([engine, "run.mjs", mode], cwd=out, timeout=15))
            if actual != expected:
                raise RuntimeError((engine, mode, actual))

    expect("success", ["promise", "checkpoint", "fulfilled"])
    expect("failure", ["promise", "checkpoint", "rejected"])
    original = (out / "load.mjs").read_bytes()
    (out / "load.mjs").write_text(THENABLE)
    expect("custom", ["then", "sync", "checkpoint", "fulfilled"] if index == 0 else
           ["promise", "then", "checkpoint", "fulfilled"])
    (out / "load.mjs").write_bytes(original)


def check_loaders(cli, folder, validator, emission, proofs):
    roots = [folder / "loader" / str(i) / "source" for i in range(2)]
    for i, view in enumerate([DIRECT, ASYNC]):
        root = roots[i]
        root.mkdir(parents=True)
        for name, text in [("view", view), ("load", LOAD), ("panel", PANEL)]:
            (root / f"{name}.mts").write_text(text)
        exercise(root, i, emission)

    proof = folder / "loader.lean"

    def run(action, status):
        proc = subprocess.run([cli, "prove-loaders", action, proof, *roots], capture_output=True, timeout=90)
        result = json.loads(proc.stdout)
        proofs.validate(result)
        if (result["status"] != status or proc.returncode != (0 if status == "PROVEN_EQUIVALENT" else 2)
                or result["application_status"] != "UNSUPPORTED"):
            raise RuntimeError(result)
        return result

    proc = subprocess.run([cli, "emission", "--runtime", *roots], capture_output=True, timeout=90)
    report = json.loads(proc.stdout)
    validator.validate(report)
    if proc.returncode != 2 or report["coverage"]["unresolved"] != 1:
        raise RuntimeError("Loader received aggregate credit")
    match, = report["loader_checks"]["analysis"]["matches"]
    for i, side in enumerate(match["sites"]):
        out = roots[i].parent / "out"
        view = (out / "view.mjs").read_bytes()
        helper = (out / "load.mjs").read_bytes()
        target = (out / "panel.mjs").read_bytes()
        request = side["import"]
        if (match["emitted_sha256"][i] != hashlib.sha256(view).hexdigest()
                or request["owner_sha256"] != hashlib.sha256(helper).hexdigest()
                or request["target_sha256"] != hashlib.sha256(target).hexdigest()
                or request["target"] != "panel.mjs" or request["owner"] != "load.mjs"
                or not helper[slice(*request["declaration"])].startswith(b"function load")
                or not view[slice(*side["callback"])].startswith([b"function", b"async function"][i])
                or view[slice(*side["selection"])] != [b"m.Panel", b"item.Panel"][i]):
            raise RuntimeError(side)
    generated = run("--emit-lean", "PROVEN_EQUIVALENT")
    checked = run("--check-lean", "PROVEN_EQUIVALENT")
    data = proof.read_bytes()
    if (checked["binding"] != generated["binding"] or checked["proof_artifact"]["sha256"] != hashlib.sha256(data).hexdigest()
            or checked["binding"]["loader_checks"]["analysis"]["matches"] != [match]):
        raise RuntimeError("Invalid loader binding")
    proof.write_bytes(data + b"\n#eval 1\n")
    run("--check-lean", "INCONCLUSIVE")
    proof.write_bytes(data)
    for root in roots:
        (root / "panel.mts").write_text(PANEL.replace("token", "other"))
    run("--check-lean", "INCONCLUSIVE")
    for root in roots:
        (root / "load.mts").write_text(THENABLE)
    run("--check-lean", "UNSUPPORTED")
    for root, view in zip(roots, [DIRECT, ASYNC]):
        (root / "load.mts").write_text(LOAD)
        declaration = view[view.index("export const Dialog"):]
        extras = [declaration.replace("Dialog", f"Extra{i}") for i in range(8)]
        (root / "view.mts").write_text(";".join([view, *extras]))
    run("--check-lean", "INCONCLUSIVE")
    print("Checked lazy loader proofs, dynamic imports, rejection and a distinguishing thenable on Node and Bun")
