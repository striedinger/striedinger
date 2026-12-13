import hashlib
import json
import subprocess

from interaction_cases import JSX


VIEW = """import {jsx} from "react/jsx-runtime";
export function Field({ onValueChange, onFocus, ...props }) {
    return jsx("div",{role:"search",children:[jsx("label",{children:["東京", jsx("input",{
        onChange:function change(e){ onValueChange(e.value) },
        onFocus:function focus(){onFocus()},
        onBlur:function blur(){onValueChange("blur")},
        onKeyDown:function key(e){if(e.key==="Escape")onValueChange("")}, ...props
    })]})]});
}"""
CALLER = """import {jsx} from "react/jsx-runtime";
import {Field as Find} from "./field.mjs";
export function Form(log) {
    return jsx(Find,{name:"q",onValueChange:log,onFocus:()=>log("focus")});
}"""
DRIVER = """import {Form} from "./form.mjs";
const log=[];
const view=Form(v=>log.push(v));
const render=p=>view.tag(p).props.children[0].props.children[1].props;
const input=render(view.props);
input.onFocus();
input.onChange({value:"東京"});
input.onKeyDown({key:"Enter"});
input.onKeyDown({key:"Escape"});
input.onBlur();
render({...view.props,onChange:()=>log.push("override")}).onChange({value:"wrong"});
console.log(JSON.stringify([view.tag(view.props).tag,log]));
"""


def check_controls(cli, folder, validator, emission, proofs):
    roots = [folder / "control" / str(i) / "source" for i in range(2)]
    compiled = []
    for i, root in enumerate(roots):
        root.mkdir(parents=True)
        view = VIEW
        if i:
            view = view.replace('("div",{role:"search",', '("search",{').replace(
                "Field({ onValueChange, onFocus, ...props }) {",
                "Field(input) { const { onValueChange, onFocus, ...props } = input;",
            )
        (root / "field.mts").write_text(view)
        (root / "form.mts").write_text(CALLER)
        config = root.parent / "tsconfig.json"
        config.write_text(json.dumps({"files": ["source/field.mts", "source/form.mts"],
                                      "compilerOptions": emission["properties"]["compiler"]["const"]["options"]}))
        subprocess.run(["pnpm", "exec", "tsc", "-p", config], check=True, timeout=60)
        output = root.parent / "out"
        compiled.append(output)
        package = output / "node_modules/react"
        package.mkdir(parents=True)
        (package / "package.json").write_text('{"type":"module","exports":{"./jsx-runtime":"./jsx.mjs"}}')
        (package / "jsx.mjs").write_text(JSX)
        (output / "run.mjs").write_text(DRIVER)
        for engine in ("node", "bun"):
            trace = json.loads(subprocess.check_output([engine, "run.mjs"], cwd=output, timeout=15))
            if trace != [("div", "search")[i], ["focus", "東京", "", "blur", "override"]]:
                raise RuntimeError(trace)

    proof = folder / "controls.lean"

    def run(action, status):
        proc = subprocess.run([cli, "prove-controls", action, proof, *roots], capture_output=True, timeout=90)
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
        raise RuntimeError("Search host got aggregate credit")
    match, = report["control_checks"]["analysis"]["matches"]
    for i, site in enumerate(match["sides"]):
        source = (compiled[i] / "field.mjs").read_bytes()
        caller = (compiled[i] / "form.mjs").read_bytes()
        if (not source[slice(*site["handlers"][3])].startswith(b"function key")
                or source[slice(*site["spread"])] != b"...props"
                or not caller[slice(*match["calls"][i]["site"])].startswith(b"jsx(Find,")
                or hashlib.sha256(source).hexdigest() != site["view_sha256"]):
            raise RuntimeError(site)
    generated = run("--emit-lean", "PROVEN_EQUIVALENT")
    checked = run("--check-lean", "PROVEN_EQUIVALENT")
    data = proof.read_bytes()
    if (checked["binding"] != generated["binding"] or checked["proof_artifact"]["sha256"] != hashlib.sha256(data).hexdigest()
            or checked["binding"]["control_checks"]["analysis"]["matches"] != [match]):
        raise RuntimeError("Invalid control binding")
    proof.write_bytes(data + b"\n#eval 1\n")
    run("--check-lean", "INCONCLUSIVE")
    proof.write_bytes(data)
    for root in roots:
        (root / "form.mts").write_text(CALLER.replace('name:"q"', 'name:"other"'))
    run("--check-lean", "INCONCLUSIVE")
    for root in roots:
        (root / "form.mts").write_text(CALLER.replace('name:"q"', 'onChange:log'))
    run("--check-lean", "UNSUPPORTED")
    for root in roots:
        (root / "form.mts").write_text(CALLER)
    (roots[1] / "field.mts").write_text(view.replace("Escape", "Enter"))
    run("--check-lean", "UNSUPPORTED")
    print("Checked search input traces on Node and Bun, rest overrides, control proofs, stale bindings and keyboard mutation")
