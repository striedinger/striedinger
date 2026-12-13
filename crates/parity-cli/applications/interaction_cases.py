from copy import deepcopy
import hashlib
import json
import subprocess


VIEW = """import {jsx, jsxs} from "react/jsx-runtime";
import {usePicker} from "./picker.mjs";
export function Filters({items}) {
    const {select, current} = usePicker();
    return jsxs("div", {role:"group", title:"東京", children:[
        jsx("button",{type:"button","aria-pressed":current===null, onClick:function reset(){select(null)}}),
        items.map(function entry(x){
            const chosen=current===x;
            return jsx("button",{type:"button","aria-pressed":chosen,onClick:function click(){select(chosen?null:x)}},x);
        })
    ]});
}"""
HOOK = """import {useOptimistic} from "react";
export function usePicker(){
    const [current, set]=useOptimistic(undefined);
    function select(name){
        const params = new URLSearchParams();
        if (name!==null) params.set("filter", name);
        set(params.toString());
    }
    return {select,current};
}"""
JSX = 'export function jsx(tag,props){return {tag,props}} export const jsxs=jsx;'
SEED = 'export function useOptimistic(v){return [v, function record(url){globalThis.log.push(url)}]}'
DRIVER = """import {Filters} from './filters.mjs'
globalThis.log=[];
const root=Filters({items:["A + B","東京"]});
for(const button of root.props.children.flat())button.props.onClick();
console.log(JSON.stringify([root.tag,root.props.role,log]));
"""
EARLY = """import {usePicker} from './picker.mjs';
try{globalThis.early=typeof usePicker().current}catch(e){globalThis.early=e.name}
"""


def check_interactions(cli, folder, validator, emission, proofs):
    roots = [folder / "interaction" / str(i) / "source" for i in range(2)]
    compiled = []
    for i, root in enumerate(roots):
        root.mkdir(parents=True)
        view = VIEW.replace('"div", {role:"group",', '"fieldset", {') if i else VIEW
        provider = HOOK.replace("export function", "const initial = undefined;\nexport function").replace("useOptimistic(undefined)", "useOptimistic(initial)") if i else HOOK
        (root / "filters.mts").write_text(view)
        (root / "picker.mts").write_text(provider)
        config = root.parent / "tsconfig.json"
        config.write_text(json.dumps({"files": ["source/filters.mts", "source/picker.mts"],
                                      "compilerOptions": emission["properties"]["compiler"]["const"]["options"]}))
        subprocess.run(["pnpm", "exec", "tsc", "-p", config], check=True, timeout=60)
        output = root.parent / "out"
        compiled.append(output)
        package = output / "node_modules/react"
        package.mkdir(parents=True)
        (package / "package.json").write_text('{"type":"module","exports":{".":"./seed.mjs","./jsx-runtime":"./jsx.mjs"}}')
        (package / "seed.mjs").write_text(SEED)
        (package / "jsx.mjs").write_text(JSX)
        (output / "run.mjs").write_text(DRIVER)
        for engine in ("node", "bun"):
            actual = json.loads(subprocess.check_output([engine, "run.mjs"], cwd=output, timeout=15))
            if actual != [("div", "fieldset")[i], (None if i else "group"), ["", "filter=A+%2B+B", "filter=%E6%9D%B1%E4%BA%AC"]]:
                raise RuntimeError(actual)

    proof = folder / "interaction.lean"

    def run(action, status):
        proc = subprocess.run([cli, "prove-interactions", action, proof, *roots], capture_output=True, timeout=90)
        result = json.loads(proc.stdout)
        proofs.validate(result)
        if (result["status"] != status or proc.returncode != (0 if status == "PROVEN_EQUIVALENT" else 2)
                or result["application_status"] != "UNSUPPORTED"):
            raise RuntimeError(result)
        return result

    proc = subprocess.run([cli, "emission", "--runtime", *roots], capture_output=True, timeout=90)
    report = json.loads(proc.stdout)
    validator.validate(report)
    if proc.returncode != 2 or report["coverage"]["unresolved"] != 2:
        raise RuntimeError("Host or initialization differences received aggregate credit")
    match, = report["interaction_checks"]["analysis"]["matches"]
    for i, site in enumerate(match["sides"]):
        source = (compiled[i] / "filters.mjs").read_bytes()
        hook = (compiled[i] / "picker.mjs").read_bytes()
        if (source[slice(*site["hook_call"])] != b"usePicker()" or hook[slice(*site["argument"])] != (b"initial" if i else b"undefined")
                or not source[slice(*site["handlers"][1])].startswith(b"function click")
                or hashlib.sha256(hook).hexdigest() != site["provider_sha256"]):
            raise RuntimeError(site)
    emitted = run("--emit-lean", "PROVEN_EQUIVALENT")
    checked = run("--check-lean", "PROVEN_EQUIVALENT")
    data = proof.read_bytes()
    if (checked["binding"] != emitted["binding"] or checked["proof_artifact"]["sha256"] != hashlib.sha256(data).hexdigest()
            or checked["binding"]["interaction_checks"]["analysis"]["matches"] != [match]):
        raise RuntimeError("Invalid interaction binding")
    invalid = deepcopy(checked)
    invalid["binding"]["interaction_checks"]["analysis"]["truncated"] = True
    if proofs.is_valid(invalid):
        raise RuntimeError("Accepted truncated interactions")
    proof.write_bytes(data + b"\n#eval 1\n")
    run("--check-lean", "INCONCLUSIVE")
    proof.write_bytes(data)
    roots.reverse()
    run("--check-lean", "INCONCLUSIVE")
    roots.reverse()
    edited = roots[1] / "picker.mts"
    edited.write_text(provider.replace('"filter"', '"other"'))
    run("--check-lean", "UNSUPPORTED")
    for i, output in enumerate(compiled):
        hook = output / "picker.mjs"
        hook.write_text('import "./early.mjs";\n' + hook.read_text())
        (output / "early.mjs").write_text(EARLY)
        (output / "cycle.mjs").write_text('import "./picker.mjs";console.log(globalThis.early)')
        early = subprocess.check_output(["node", "cycle.mjs"], cwd=output, text=True, timeout=15).strip()
        if early != ("ReferenceError" if i else "undefined"):
            raise RuntimeError(early)
    print("Checked button traces on Node and Bun, interaction proofs, key mutation and cyclic ESM early read on Node")
