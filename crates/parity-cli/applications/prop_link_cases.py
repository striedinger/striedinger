from copy import deepcopy
import hashlib
import json
import os
from pathlib import Path
import subprocess


ROOT = Path(__file__).resolve().parents[3]
VIEWS = [
    'export function Button({title, type = "button", ...other}) {',
    'export function Button(input) {\nconst {title, type = "button", ...other} = input;',
]
BODY = """
    if (title === failure) throw title;
    return [title, type, other];
}
export const failure = {};
"""
CALLER = """import {Button as View} from "./button.js";
export function create(data) {
    return <View title={data.title} type={data.type} disabled={data.disabled} data-id="東京">{data.child}</View>
}
export function spread(data, condition, extra) {
    return <View title={data.title} {...(condition ? {type:data.type, optional:data.child} : null)}
        disabled={data.disabled} {...(extra ? {extra} : {})} data-id="東京" />
}
"""
DRIVER = """
import {create, spread} from "./parent.js";
import {Button, failure} from "./button.js";
import assert from "node:assert/strict";
import {jsx} from "react/jsx-runtime";

let count = 0;
const values = [undefined, null, false, 0, -0, NaN, Symbol(), {}, () => 1];
for (const title of [...values, failure]) for (const type of values) {
    const disabled = {active:true};
    const child = Symbol();
    const element = create({title, type, disabled, child});
    assert.equal(element.type, Button);
    assert.equal(Object.getPrototypeOf(element.props), Object.prototype);
    assert.deepEqual(Reflect.ownKeys(element.props), ["title", "type", "disabled", "data-id", "children"]);
    for (const d of Object.values(Object.getOwnPropertyDescriptors(element.props))) {
        assert.ok(d.enumerable && "value" in d);
    }
    if (title === failure) {
        assert.throws(() => element.type(element.props), error => error === failure);
    } else {
        const [label, variant, rest] = element.type(element.props);
        assert.equal(label, title);
        assert.equal(variant, type === undefined ? "button" : type);
        assert.deepEqual(Reflect.ownKeys(rest), ["disabled", "data-id", "children"]);
        assert.equal(rest.disabled, disabled);
        assert.equal(rest.children, child);
    }
    for (const condition of [true, false]) for (const extra of [0, {}]) {
        const view = spread({title, type, disabled, child}, condition, extra);
        const keys = [...(condition ? ["optional"] : []), "disabled", ...(extra ? ["extra"] : []), "data-id"];
        assert.deepEqual(Reflect.ownKeys(view.props), ["title", ...(condition ? ["type"] : []), ...keys]);
        if (title === failure) {
            assert.throws(() => view.type(view.props), error => error === failure);
        } else {
            const [label, variant, rest] = view.type(view.props);
            assert.equal(label, title);
            assert.equal(variant, !condition || type === undefined ? "button" : type);
            assert.deepEqual(Reflect.ownKeys(rest), keys);
            assert.equal(rest.disabled, disabled);
            if (condition) assert.equal(rest.optional, child);
            if (extra) assert.equal(rest.extra, extra);
        }
        count++;
    }
    count++;
}
const data = {title:"plain"};
assert.equal(jsx(Button,data).props, data);
const keyed = {key:"x", title:"keyed"};
assert.notEqual(jsx(Button,keyed).props, keyed);
console.log(count);
"""


def exercise(roots, emission):
    resolve = """const peers = require("node:module").createRequire(require.resolve("@testing-library/react"));
require("node:assert/strict").equal(peers("react/package.json").version, "19.3.1");
process.stdout.write(peers.resolve("react/package.json"));"""
    react = Path(subprocess.check_output(["node", "-e", resolve], cwd=ROOT, text=True, timeout=15)).parent
    for root in roots:
        config = root.parent / "config.json"
        config.write_text(json.dumps({"files": ["source/button.tsx", "source/parent.tsx"],
                                      "compilerOptions": emission["properties"]["compiler"]["const"]["options"]}))
        subprocess.run(["pnpm", "exec", "tsc", "-p", config], check=True, timeout=60)
        out = root.parent / "out"
        (out / "package.json").write_text('{"type":"module"}')
        (out / "node_modules").mkdir()
        (out / "node_modules/react").symlink_to(react)
        (out / "run.mjs").write_text(DRIVER)
        for engine in ("node", "bun"):
            actual = subprocess.check_output([engine, "run.mjs"], env={"PATH": os.environ["PATH"], "NODE_ENV": "production"}, cwd=out, timeout=15)
            if actual.strip() != b"450":
                raise RuntimeError(actual)


def check_prop_links(cli, folder, validator, emission, proofs):
    roots = [folder / "prop-links" / str(i) / "source" for i in range(2)]
    for root, view in zip(roots, VIEWS, strict=True):
        root.mkdir(parents=True)
        (root / "button.tsx").write_text(view + BODY)
        (root / "parent.tsx").write_text(CALLER)
    exercise(roots, emission)
    proof = folder / "props.lean"

    def run(action, status):
        proc = subprocess.run([cli, "prove-props", action, proof, *roots], capture_output=True, timeout=90)
        result = json.loads(proc.stdout)
        proofs.validate(result)
        if (result["status"] != status or proc.returncode != (0 if status == "PROVEN_EQUIVALENT" else 2)
                or result["application_status"] != "UNSUPPORTED"):
            raise RuntimeError(result)
        return result

    proc = subprocess.run([cli, "emission", "--runtime", *roots], capture_output=True, timeout=60)
    runtime = json.loads(proc.stdout)
    validator.validate(runtime)
    if proc.returncode != 2 or runtime["coverage"]["unresolved"] != 1 or runtime.get("assume_data_props"):
        raise RuntimeError("Caller links changed the application policy")
    emitted = run("--emit-lean", "PROVEN_EQUIVALENT")
    checked = run("--check-lean", "PROVEN_EQUIVALENT")
    if checked["binding"] != emitted["binding"]:
        raise RuntimeError("Unstable source binding")
    links = runtime["prop_links"]
    del links["duration_ms"]
    if links != checked["binding"]["prop_links"]:
        raise RuntimeError("Unrelated runtime and proof inputs")
    match, optional = links["analysis"]["matches"]
    expected = {"left": {"left": {"left": {"left": ["title"],
                "right": {"index": 0, "yes": ["type", "optional"], "no": []}},
                "right": ["disabled"]}, "right": {"index": 1, "yes": ["extra"], "no": []}},
                "right": ["data-id"]}
    if (links["analysis"]["gaps"] != [[], []] or checked["proof_artifact"]["theorems"] != 2
            or any(site["supplied"] != expected for site in optional["sites"])):
        raise RuntimeError("Incomplete finite spread evidence")
    for i, site in enumerate(match["sites"]):
        code = (roots[i].parent / "out/parent.js").read_bytes()
        start, end = site["call"]
        if (hashlib.sha256(code[start:end]).hexdigest() != match["call_sha256"]
                or site["supplied"] != ["title", "type", "disabled", "data-id", "children"]):
            raise RuntimeError(site)
    for names in (["key"], ["title", "title"], ["ref"], ["__proto__"]):
        altered = deepcopy(checked)
        altered["binding"]["prop_links"]["analysis"]["matches"][0]["sites"][0]["supplied"] = names
        if proofs.is_valid(altered):
            raise RuntimeError("Accepted invalid props")
    raw = proof.read_bytes()
    if (emitted["proof_artifact"]["sha256"] != hashlib.sha256(raw).hexdigest()
            or emitted["proof_artifact"]["axioms"] != []):
        raise RuntimeError("Incorrect proof digest or dependencies")
    proof.write_bytes(raw.replace(b"rfl rfl", b"rfl sorry"))
    run("--check-lean", "INCONCLUSIVE")
    proof.write_bytes(raw)
    (roots[1] / "parent.tsx").write_text(CALLER.replace("extra ? {extra}", "extra ? {key: extra}"))
    run("--check-lean", "UNSUPPORTED")
    proc = subprocess.run([cli, "emission", "--runtime", *roots], capture_output=True, timeout=60)
    rejected = json.loads(proc.stdout)
    validator.validate(rejected)
    scan = rejected["prop_links"]["analysis"]
    if (proc.returncode != 2 or scan["matches"] or
            [[gap["reason"] for gap in side] for side in scan["gaps"]] !=
            [["unsupported_sibling", "unsupported_sibling"], ["unsupported_sibling", "unsupported_use"]]):
        raise RuntimeError("Reserved key hidden in a branch")
    for root in roots:
        (root / "parent.tsx").write_text(CALLER.replace("data.title", "data.label"))
    run("--check-lean", "INCONCLUSIVE")
    (roots[0] / "parent.tsx").write_text(CALLER)
    run("--check-lean", "UNSUPPORTED")
    print("Checked JSX prop links, production React pass-through, rest order, throwing bodies, stale and edited Lean artifacts")
