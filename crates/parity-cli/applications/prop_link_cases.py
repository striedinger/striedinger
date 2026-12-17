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
export function guarded(data) {
    const active = data.active;
    if (!active) return null;
    return <section id={data.id}>{data.first}{data.enabled ? <View title={data.title}/> : null}</section>
}
"""
INITIALIZED = """import {Button as View} from "./button.js";
import {load, label} from "./state.js";
export function initialized({title:first="fallback", title:second}, enabled) {
    const {active=true, name} = load();
    if (!active) return null;
    return <View title={enabled ? first : second} name={name} label={label} />
}
"""
HELPERS = """import {use} from "library";
export const state = {};
export function read(){const v = use(state); if(!v) throw new Error("missing"); return v}
export function direct(){return use(state)}
export function nullable(){return use(state) ?? undefined}
"""
ORDERED = """import {Button as View} from "./button.js";
import {inspect} from "library";
export function ordered(data, flag, previous) {
    return previous ?? <View title={inspect(data.first, [flag && data.yes, flag || data.no, flag ?? data.missing])}/>
}
"""
HANDLERS = """import {Button as View} from "./button.js";
import {live} from "library";
export function handlers(invoke, data) {
    return <View onClick={function dispatch(event){return invoke(data.value, event, live)}}
        onCancel={function(){void invoke(live)}}/>
}
"""
BINDINGS = """import {Button as View} from "./button.js";
export function bindings(data) {
    const handler = submit;
    const [title,,other] = data;
    async function submit() { return other }
    return <View title={title} other={other} onClick={handler}/>;
}
"""
EXPRESSIONS = """import {Button as View} from "./button.js";
export function expressions(data, left, right) {
    return <View same={left === right} different={left !== right} disabled={left?.disabled} nested={{ref:left}}
        title={`${data.first}|${data.last}`} active={Boolean(left)}
        label={data.format(data.input)} count={Math.round(data.count * 2)}
        click={left ? function play(){return data.play(right)} : function stop(){data.first; data.stop()}} />
}
"""
DRIVER = """
import {expressions} from "./expressions.js";
import {bindings} from "./bindings.js";
import {handlers} from "./handlers.js";
import {replace} from "library";
import {ordered} from "./ordered.js";
import {read, direct, nullable, state} from "./helpers.js";
import {initialized} from "./initialized.js";
import {create, spread, guarded} from "./parent.js";
import {Button, failure} from "./button.js";
import assert from "node:assert/strict";
import {jsx} from "react/jsx-runtime";

let count = 0;
const values = [undefined, null, false, 0, -0, NaN, Symbol(), {}, () => 1];
for (const value of [...values, true, ""]) {
    let calls = 0;
    globalThis.boundary = arg => {
        assert.equal(arg, state);
        calls++;
        return value;
    };
    if (value) assert.equal(read(), value);
    else assert.throws(read, {name:"Error", message:"missing"});
    assert.equal(direct(), value);
    assert.equal(nullable(), value === null ? undefined : value);
    assert.equal(calls, 3);
}
globalThis.boundary = () => {throw failure};
for (const op of [read, direct, nullable]) assert.throws(op, e => e === failure);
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
for (const condition of [false, 0, "", null, undefined, NaN, 0n, true, {}, Symbol()]) {
    const order = ["title", ...(condition ? ["type", "child"] : []), "disabled"];
    for (const stop of [...order, null]) {
        const seen = [];
        const input = new Proxy({}, {get(_, key) {
            seen.push(key);
            if (key === stop) throw failure;
            return seen.length;
        }});
        if (stop) {
            assert.throws(() => spread(input, condition, null), error => error === failure);
            assert.deepEqual(seen, order.slice(0, order.indexOf(stop) + 1));
        } else {
            const {props} = spread(input, condition, null);
            assert.deepEqual(seen, order);
            assert.equal(props.disabled, order.length);
        }
    }
}
for (const active of [0, 1]) for (const enabled of [false, true]) {
    const order = ["active", ...(active ? ["id", "first", "enabled", ...(enabled ? ["title"] : [])] : [])];
    for (const stop of [...order, null]) {
        const seen = [];
        const input = new Proxy({active, enabled, title: "ok"}, {get(obj, key) {
            seen.push(key);
            if (key === stop) throw failure;
            return obj[key];
        }});
        if (stop) {
            assert.throws(() => guarded(input), error => error === failure);
            assert.deepEqual(seen, order.slice(0, order.indexOf(stop) + 1));
        } else {
            const out = guarded(input);
            assert.deepEqual(seen, order);
            assert.equal(out === null, !active);
            if (active) assert.equal(out.props.children[1]?.props.title, enabled ? "ok" : undefined);
        }
    }
}
for (const input of [null, undefined]) assert.throws(() => initialized(input), TypeError);
for (const v of [undefined, null, 0, false, "ok"]) for (const enabled of [true, false]) {
    const order = ["title", "title", "load", "active", "name"];
    for (let stop = 0; stop <= order.length; stop++) {
        const trace = [];
        function observe(key, value) {
            trace.push(key);
            if (trace.length === stop) throw failure;
            return value;
        }
        const source = new Proxy({}, {get(_, k) { return observe(k, trace.length ? "again" : v); }});
        globalThis.load = () => observe("load", new Proxy({}, {
            get(_, k) { return observe(k, k === "active" ? undefined : v); }
        }));
        if (stop) {
            assert.throws(() => initialized(source, enabled), error => error === failure);
            assert.deepEqual(trace, order.slice(0, stop));
        } else {
            const {props} = initialized(source, enabled);
            assert.deepEqual(trace, order);
            assert.equal(props.title, enabled ? (v === undefined ? "fallback" : v) : "again");
            assert.equal(props.name, v);
            assert.equal(props.label, "updated");
        }
    }
}
const data = {title:"plain"};
assert.equal(jsx(Button,data).props, data);
const keyed = {key:"x", title:"keyed"};
assert.notEqual(jsx(Button,keyed).props, keyed);
for (const [flag, order, values] of [
    [true, ["first", "yes"], ["yes", true, true]],
    [0, ["first", "no"], [0, "no", 0]],
    [-0, ["first", "no"], [-0, "no", -0]],
    [NaN, ["first", "no"], [NaN, "no", NaN]],
    [null, ["first", "no", "missing"], [null, "no", "missing"]],
    [undefined, ["first", "no", "missing"], [undefined, "no", "missing"]],
]) {
    const previous = ordered(new Proxy({}, {get(){throw failure}}), true, flag ?? false);
    assert.equal(previous, flag ?? false);
    for (const stop of [...order, "call", null]) {
        const trace = [];
        const observe = k => {
            trace.push(k);
            if (stop === k) throw failure;
            return k;
        };
        const source = new Proxy({}, { get: (_, k) => observe(k) });
        globalThis.inspect = (receiver, first, items) => {
            assert.equal(receiver, undefined);
            assert.equal(first, "first");
            assert.deepEqual(items, values);
            observe("call");
            return items;
        };
        if (stop === null) assert.deepEqual(ordered(source, flag, flag == null ? flag : undefined).props.title, values);
        else assert.throws(() => ordered(source, flag, flag == null ? flag : undefined), e => e === failure);
        const events = [...order, "call"];
        assert.deepEqual(trace, stop === null ? events : events.slice(0, events.indexOf(stop) + 1));
    }
}
const timeline = [];
const receiver = new Proxy({}, {get(_, key) {
    timeline.push(key);
    replace("after getter");
    return 12;
}});
function listener(...args) {
    assert.equal(this, undefined);
    timeline.push(args);
    return receiver;
}
const one = handlers(listener, receiver).props;
const two = handlers(listener, receiver).props;
assert.deepEqual(timeline, []);
assert.notEqual(one.onClick, two.onClick);
assert.notEqual(one.onClick.prototype, two.onClick.prototype);
assert.equal(one.onClick.name, "dispatch");
assert.equal(one.onClick.length, 1);
assert.equal(one.onCancel.name, "onCancel");
assert.equal(one.onCancel.length, 0);
replace("later");
assert.equal(one.onCancel(), undefined);
assert.equal(one.onClick(), receiver);
assert.equal(two.onClick(false, 9), receiver);
assert.deepEqual(timeline, [["later"], "value", [12, undefined, "after getter"], "value", [12, false, "after getter"]]);
const poison = handlers(listener, {get value(){throw failure}}).props;
assert.throws(() => poison.onClick(), e => e === failure);
assert.equal(timeline.length, 5);
const throws = handlers(() => {throw failure}, receiver).props;
assert.throws(() => throws.onCancel(), e => e === failure);
const readsElision = process.versions.bun === "1.4.5";
for (const [fail, expected] of [
    ["elision", "INndvndndvrc"],
    ["", "INndvndndvrc"], ["I","I"], ["N","IN"], ["n","INn"], ["d","INnd"],
    ["v","INndv"], ["r","INndvndndvr"], ["c","INndvndndvrc"],
    ["done","INndvnd"], ["badNext","INn"], ["badClose","INndvndndvrc"],
    ["missing","INndvndndvr"], ["badMethod","INndvndndvr"]
]) {
    let trace = "", step = 0;
    function record(k) {
        trace += k;
        if (k === fail) throw failure;
    }
    const iterator = {
        get next() {
            record("N");
            return function () {
                assert.equal(this, iterator);
                record("n");
                if (fail === "badNext") return 1;
                step++;
                return {
                    get done() { record("d"); return fail === "done" && step === 2 ? {} : 0 },
                    get value() {
                        record("v");
                        if (step === 2 && fail === "elision") throw failure;
                        return step;
                    }
                };
            };
        },
        get return() {
            record("r");
            if (fail === "missing") return null;
            if (fail === "badMethod") return 1;
            return function () {
                assert.equal(this, iterator);
                record("c");
                return fail === "badClose" ? 0 : {};
            };
        }
    };
    const invoke = () => bindings({[Symbol.iterator]() { record("I"); return iterator }}).props;
    if (fail.startsWith("bad")) assert.throws(invoke, TypeError);
    else if (fail.length === 1 || (readsElision && fail === "elision")) assert.throws(invoke, e => e === failure);
    else {
        const {title, other, onClick} = invoke();
        assert.equal(title, 1);
        assert.equal(other, fail === "done" ? undefined : 3);
        assert.equal(onClick.name, "submit");
        assert.equal(onClick.length, 0);
        assert.equal(await onClick(), other);
        assert.notEqual(bindings([]).props.onClick, onClick);
    }
    const bunTrace = fail === "elision" ? "INndvndv" : expected.replace("ndnd", "ndvnd");
    assert.equal(trace, readsElision ? bunTrace : expected, fail);
}
{
    const samples = [...values, Infinity, -Infinity, 1n, 1, "1", "", true, Symbol(), new Number(1)];
    for (const a of samples) for (const b of samples) {
        const props = expressions({first:"a",last:"b",format(){},count:2}, a, b).props;
        const same = !Number.isNaN(a) && !Number.isNaN(b) &&
            (Object.is(a,b) || (typeof a === "number" && typeof b === "number" && !a && !b));
        assert.equal(props.same,same);
        assert.equal(props.different,!same);
        assert.equal(props.active,Boolean(a));
    }
    const order = ["optional","first","convert","last","method","argument","call","count"];
    for (const stop of [...order,null]) {
        const trace = [];
        function step(k,v) {trace.push(k); if (stop===k) throw failure; return v;}
        const input = {
            get first() {return step("first",{[Symbol.toPrimitive](hint) {
                assert.equal(hint,"string");
                return step("convert","A");
            }});},
            get last() {return step("last","B");},
            get format() {return step("method",function(x) {
                assert.equal(this,input);
                return step("call",x);
            });},
            get input() {return step("argument",7);},
            get count() {return step("count",1.25);},
            play(x) {assert.equal(this,input); return step("play",x);}
        };
        const render = () => expressions(input,{get disabled(){return step("optional",false);}},42).props;
        if (stop) {
            assert.throws(render,e => e === failure);
            assert.deepEqual(trace,order.slice(0,order.indexOf(stop)+1));
        } else {
            const props=render();
            assert.deepEqual(trace,order);
            assert.deepEqual([props.title,props.label,props.count],["A|B",7,3]);
            assert.equal(props.click(),42);
            assert.deepEqual(trace,[...order,"play"]);
        }
    }
}
console.log(count);
"""


def exercise(roots, emission):
    resolve = """const peers = require("node:module").createRequire(require.resolve("@testing-library/react"));
require("node:assert/strict").equal(peers("react/package.json").version, "19.3.1");
process.stdout.write(peers.resolve("react/package.json"));"""
    react = Path(subprocess.check_output(["node", "-e", resolve], cwd=ROOT, text=True, timeout=15)).parent
    for root in roots:
        config = root.parent / "config.json"
        (root / "initialized.tsx").write_text(INITIALIZED)
        (root / "helpers.ts").write_text(HELPERS)
        (root / "ordered.tsx").write_text(ORDERED)
        (root / "handlers.tsx").write_text(HANDLERS)
        (root / "bindings.tsx").write_text(BINDINGS)
        (root / "expressions.tsx").write_text(EXPRESSIONS)
        config.write_text(json.dumps({"files": ["source/button.tsx", "source/parent.tsx", "source/initialized.tsx", "source/helpers.ts", "source/ordered.tsx", "source/handlers.tsx", "source/bindings.tsx", "source/expressions.tsx"],
                                      "compilerOptions": emission["properties"]["compiler"]["const"]["options"]}))
        subprocess.run(["pnpm", "exec", "tsc", "-p", config], check=True, timeout=60)
        out = root.parent / "out"
        (out / "package.json").write_text('{"type":"module"}')
        (out / "node_modules").mkdir()
        (out / "node_modules/react").symlink_to(react)
        (root / "initialized.tsx").unlink()
        (root / "helpers.ts").unlink()
        (root / "ordered.tsx").unlink()
        (root / "handlers.tsx").unlink()
        (root / "bindings.tsx").unlink()
        (root / "expressions.tsx").unlink()
        package = out / "node_modules/library"
        package.mkdir()
        (package / "package.json").write_text('{"type":"module","exports":"./index.js"}')
        (package / "index.js").write_text("export let live; export function replace(x){live=x} export function use(value){return globalThis.boundary(value)} export function inspect(...args){return globalThis.inspect(this,...args)}")
        (out / "state.js").write_text('export let label = "initial"; export function load(){label="updated"; return globalThis.load()}')
        (out / "run.mjs").write_text(DRIVER)
        for engine in ("node", "bun"):
            actual = subprocess.check_output([engine, "run.mjs"], env={"PATH": os.environ["PATH"], "NODE_ENV": "production"}, cwd=out, timeout=15)
            if actual.strip() != b"450":
                raise RuntimeError(actual)


def check_trace_model():
    models = ROOT / "crates/parity-core/proofs"
    source = b"".join((models / name).read_bytes() for name in ("DataProps.lean", "PropLinks.lean", "Evaluation.lean", "Arguments.lean", "Iterator.lean", "CallerEntry.lean", "SlotMap.lean", "Initialize.lean", "Captures.lean", "CallerFlow.lean"))
    if hashlib.sha256(source).hexdigest() != "3f495c89b50cc9c0a8841b9d91e873f8c16455c9815c6de461217dd52313c35c":
        raise ValueError("Unexpected argument model")
    trace = Path(__file__).with_name("argument-trace.lean").read_bytes()
    result = subprocess.run(["lean", "-M2048", "-T200000", "--stdin"], input=source + trace,
                            capture_output=True, timeout=20, check=True)
    expected = [f"'Parity.{name}' does not depend on any axioms" for name in
                ("DataProps.relocation", "PropLinks.verify", "PropLinks.verifyBranches", "PropLinks.arguments",
                 "PropLinks.entry", "PropLinks.noFragments", "PropLinks.invokeRename", "PropLinks.mapped", "PropLinks.Init.independentCalls", "PropLinks.Init.prove", "PropLinks.Captures.prove", "PropLinks.Flow.prove")]
    if result.stderr or result.stdout.decode().splitlines() != expected:
        raise RuntimeError("Unaudited argument proof dependencies")


def check_prop_links(cli, folder, validator, emission, proofs):
    check_trace_model()
    roots = [folder / "prop-links" / str(i) / "source" for i in range(2)]
    for root, view in zip(roots, VIEWS, strict=True):
        root.mkdir(parents=True)
        (root / "button.tsx").write_text(view + BODY)
        (root / "parent.tsx").write_text(CALLER)
    exercise(roots, emission)
    proof = folder / "props.lean"

    def run(action, status, strict=False, entry=False, initialization=False, linked=False, flow=False):
        flags = ["--require-flow"] if flow else ["--require-linked-calls"] if linked else ["--require-initialization"] if initialization else ["--require-entry"] if entry else ["--require-arguments"] if strict else []
        proc = subprocess.run([cli, "prove-props", *flags, action, proof, *roots], capture_output=True, timeout=90)
        result = json.loads(proc.stdout)
        proofs.validate(result)
        if (result["require_flow"] != flow or result["require_linked_calls"] != linked or result["require_initialization"] != (initialization or linked)
                or result["require_entry"] != entry
                or result["require_arguments"] != (strict or entry or initialization or linked)
                or result["status"] != status or proc.returncode != (0 if status == "PROVEN_EQUIVALENT" else 2)
                or result["application_status"] != "UNSUPPORTED"):
            raise RuntimeError(result)
        return result

    proc = subprocess.run([cli, "emission", "--runtime", *roots], capture_output=True, timeout=60)
    runtime = json.loads(proc.stdout)
    validator.validate(runtime)
    if proc.returncode != 2 or runtime["coverage"]["unresolved"] != 1 or runtime.get("assume_data_props"):
        raise RuntimeError("Caller links changed the application policy")
    emitted = run("--emit-lean", "PROVEN_EQUIVALENT")
    checked = run("--check-lean", "PROVEN_EQUIVALENT", entry=True)
    run("--check-lean", "UNSUPPORTED", linked=True)
    if checked["binding"] != emitted["binding"]:
        raise RuntimeError("Unstable source binding")
    links = runtime["prop_links"]
    del links["duration_ms"]
    if links != checked["binding"]["prop_links"]:
        raise RuntimeError("Unrelated runtime and proof inputs")
    match, optional, guarded = links["analysis"]["matches"]
    paths = guarded["entry"]
    if (paths[0] != paths[1] or paths[0]["fragments"] or
            [a["role"] for a in paths[0]["actions"]] !=
            ["declaration", "falsy", "factory", "tag", "field", "element", "truthy", "factory", "tag"]):
        raise RuntimeError("Incorrect caller entry order")
    expected = {"left": {"left": {"left": {"left": ["title"],
                "right": {"index": 0, "yes": ["type", "optional"], "no": []}},
                "right": ["disabled"]}, "right": {"index": 1, "yes": ["extra"], "no": []}},
                "right": ["data-id"]}
    if (links["analysis"]["gaps"] != [[], []] or checked["proof_artifact"]["theorems"] != 3
            or any(site["supplied"] != expected for site in optional["sites"])):
        raise RuntimeError("Incomplete finite spread evidence")
    for i, site in enumerate(match["sites"]):
        code = (roots[i].parent / "out/parent.js").read_bytes()
        start, end = site["call"]
        if (hashlib.sha256(code[start:end]).hexdigest() != match["call_sha256"][i]
                or site["supplied"] != ["title", "type", "disabled", "data-id", "children"]):
            raise RuntimeError(site)
    for names in (["key"], ["title", "title"], ["ref"], ["__proto__"]):
        altered = deepcopy(checked)
        altered["binding"]["prop_links"]["analysis"]["matches"][0]["sites"][0]["supplied"] = names
        if proofs.is_valid(altered):
            raise RuntimeError("Accepted invalid props")
    for item in (match, optional, guarded):
        if item["evaluation"] != "from_bindings" or item["arguments"][0] != item["arguments"][1]:
            raise RuntimeError("Missing argument plans")
    altered = deepcopy(checked)
    row = altered["binding"]["prop_links"]["analysis"]["matches"][0]
    row["evaluation"] = "paired_values"
    del row["arguments"]
    if proofs.is_valid(altered):
        raise RuntimeError("Accepted a conditional-only result as strict")
    altered = deepcopy(checked)
    del altered["binding"]["prop_links"]["analysis"]["matches"][0]["entry"]
    if proofs.is_valid(altered):
        raise RuntimeError("Missing entry accepted as strict")
    raw = proof.read_bytes()
    if sum(b"ArgumentsAgree " in line and b"EntryAgree " in line and b"Correspond " in line
           for line in raw.splitlines() if line.startswith(b"theorem checked")) != 3:
        raise RuntimeError("Missing evaluation theorem")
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
            [["unsupported_sibling"] * 3, ["unsupported_sibling", "unsupported_use", "unsupported_sibling"]]):
        raise RuntimeError("Reserved key hidden in a branch")
    for root in roots:
        (root / "parent.tsx").write_text(CALLER.replace("data.title", "data.label"))
    run("--check-lean", "INCONCLUSIVE")
    (roots[0] / "parent.tsx").write_text(CALLER)
    run("--check-lean", "UNSUPPORTED")
    for root in roots:
        (root / "parent.tsx").write_text(CALLER.replace("data.title", "lookup(data)"))
    proof = folder / "conditional-only.lean"
    conditional = run("--emit-lean", "PROVEN_EQUIVALENT")
    if any(row["evaluation"] != "paired_values" for row in conditional["binding"]["prop_links"]["analysis"]["matches"]):
        raise RuntimeError("Opaque calls received argument evidence")
    run("--check-lean", "UNSUPPORTED", strict=True)
    single = CALLER.split("export function spread")[0]
    (roots[0] / "parent.tsx").write_text(single)
    (roots[1] / "parent.tsx").write_text(single.replace("title={data.title}", 'title={data["title"]}'))
    proof = folder / "rewritten-arguments.lean"
    revised = run("--emit-lean", "PROVEN_EQUIVALENT", strict=True)
    item, = revised["binding"]["prop_links"]["analysis"]["matches"]
    if item["call_sha256"][0] == item["call_sha256"][1]:
        raise RuntimeError("Expected a changed emitted call")
    run("--check-lean", "PROVEN_EQUIVALENT", strict=True)
    (roots[1] / "parent.tsx").write_text(single.replace("title={data.title}", 'title={data["type"]}'))
    run("--check-lean", "UNSUPPORTED", strict=True)
    moved = 'export const padding = "☃";\n' + single
    (roots[1] / "parent.tsx").write_text(moved)
    proof = folder / "prop-links" / "mapped-slots.lean"
    shifted = run("--emit-lean", "PROVEN_EQUIVALENT")
    run("--check-lean", "PROVEN_EQUIVALENT")
    row, = shifted["binding"]["prop_links"]["analysis"]["matches"]
    slot, = row["slot_map"]["pairs"]
    if (row["evaluation"] != "mapped_bindings" or slot["slots"][0] == slot["slots"][1]
            or b"MappedAgree " not in proof.read_bytes().split(b"theorem checked0 : ")[1]):
        raise RuntimeError("Missing declaration map")
    run("--check-lean", "UNSUPPORTED", strict=True)
    run("--check-lean", "UNSUPPORTED", initialization=True)
    if "remaining_fragments" in row["initialization"]:
        raise RuntimeError("Mapped remainder counted as discharged")
    shifted["require_arguments"] = True
    if proofs.is_valid(shifted):
        raise RuntimeError("Mapped bindings accepted by strict module policy")
    shifted["require_arguments"] = False
    del row["slot_map"]
    if proofs.is_valid(shifted):
        raise RuntimeError("Mapped claim without a map")
    (roots[1] / "parent.tsx").write_text(moved.replace("create(data)", "create(other, data)"))
    stale = run("--check-lean", "INCONCLUSIVE")
    if stale["binding"]["prop_links"]["analysis"]["matches"][0]["evaluation"] != "paired_values":
        raise RuntimeError("Reordered parameters received slot correspondence")
    for root in roots:
        (root / "parent.tsx").write_text(single.replace("return <View", "const ctx = read(data); return <View"))
    proof = folder / "partial-entry.lean"
    partial = run("--emit-lean", "PROVEN_EQUIVALENT", strict=True)
    row, = partial["binding"]["prop_links"]["analysis"]["matches"]
    if row["entry"][0]["fragments"] != 1 or row["entry"][0]["actions"][0]["operation"] != "fragment":
        raise RuntimeError("Missing earlier effect assumption")
    run("--check-lean", "UNSUPPORTED", entry=True)
    run("--check-lean", "UNSUPPORTED", initialization=True)
    if row["initialization"]["remaining_fragments"] != 1:
        raise RuntimeError("Lost fragment after initialization")
    partial["require_entry"] = True
    if proofs.is_valid(partial):
        raise RuntimeError("Conditional prefix accepted as complete")
    for root in roots:
        (root / "parent.tsx").write_text(INITIALIZED)
    proof = folder / "initialized.lean"
    initialized = run("--emit-lean", "PROVEN_EQUIVALENT", initialization=True)
    run("--check-lean", "PROVEN_EQUIVALENT", initialization=True)
    run("--check-lean", "UNSUPPORTED", linked=True)
    run("--check-lean", "UNSUPPORTED", entry=True)
    row, = initialized["binding"]["prop_links"]["analysis"]["matches"]
    init = row["initialization"]
    if (init["remaining_fragments"] != 0 or row["entry"][0]["fragments"] != 1
            or b"Init.Agree " not in proof.read_bytes().split(b"theorem checked0 : ")[1]):
        raise RuntimeError("Missing initialization theorem")
    init["remaining_fragments"] = 1
    if proofs.is_valid(initialized):
        raise RuntimeError("Unresolved path accepted as strict initialization")
    del row["initialization"]
    if proofs.is_valid(initialized):
        raise RuntimeError("Missing initialization accepted")
    for root in roots:
        (root / "parent.tsx").write_text(INITIALIZED.replace("fallback", "changed"))
    run("--check-lean", "INCONCLUSIVE", initialization=True)
    for root in roots:
        (root / "parent.tsx").write_text(INITIALIZED.replace('"fallback"', 'load()'))
    run("--check-lean", "UNSUPPORTED", initialization=True)
    helper = 'export function read(){ return {title: 1} }'
    page = """import {Button as View} from "./button.js";
import {read} from "./state.js";
export function Page(){ const {title}=read(); return <View title={title}/> }
"""
    for root in roots:
        (root / "parent.tsx").write_text(page)
        (root / "state.ts").write_text(helper)
    proof = folder / "prop-links" / "linked.lean"
    linked = run("--emit-lean", "PROVEN_EQUIVALENT", linked=True)
    run("--check-lean", "PROVEN_EQUIVALENT", linked=True)
    row, = linked["binding"]["prop_links"]["analysis"]["matches"]
    plan = row["initialization"]["plans"][1]
    if (plan["declarations"][0]["link"]["linked"]["module"] != "state.js"
            or b"Init.Independent " not in proof.read_bytes().split(b"theorem checked0 : ")[1]):
        raise RuntimeError("Missing linked call evidence")
    plan["declarations"][0]["link"] = {"unresolved":"different_body"}
    if proofs.is_valid(linked):
        raise RuntimeError("Unresolved callee passed the strict schema")
    (roots[1] / "state.ts").write_text(helper.replace("1", "2"))
    rejected = run("--check-lean", "UNSUPPORTED", linked=True)
    run("--check-lean", "INCONCLUSIVE", initialization=True)
    decl = rejected["binding"]["prop_links"]["analysis"]["matches"][0]["initialization"]["plans"][0]["declarations"][0]
    if decl["link"] != {"unresolved":"different_body"}:
        raise RuntimeError("Changed dependency received linked credit")
    proof = folder / "prop-links" / "refused.lean"
    run("--emit-lean", "UNSUPPORTED", linked=True)
    if proof.exists():
        raise RuntimeError("Emitted an artifact with an unresolved initializer")
    for root in roots:
        (root / "state.ts").write_text(HELPERS)
        (root / "parent.tsx").write_text(page.replace("{read}", "{read, nullable, direct}").replace(
            "const {title}=read();", "const x=direct(); const y=nullable(); const {title}=read();"))
    proof = folder / "prop-links" / "guarded.lean"
    run("--emit-lean", "PROVEN_EQUIVALENT", linked=True)
    (roots[1] / "state.ts").write_text(HELPERS.replace("!v", "v"))
    run("--check-lean", "UNSUPPORTED", linked=True)
    for root in roots:
        (root / "state.ts").write_text(HELPERS.replace('"library"', '"./hidden"'))
    run("--check-lean", "UNSUPPORTED", linked=True)
    for root in roots:
        (root / "state.ts").write_text(helper)
        (root / "parent.tsx").write_text(page.replace("return <View", "const a=title; const b=read(); return <View"))
    run("--check-lean", "UNSUPPORTED", linked=True)
    for root in roots:
        (root / "state.ts").write_text(helper)
        (root / "parent.tsx").write_text(ORDERED)
    proof = folder / "prop-links" / "ordered.lean"
    ordered = run("--emit-lean", "PROVEN_EQUIVALENT", initialization=True)
    row, = ordered["binding"]["prop_links"]["analysis"]["matches"]
    if row["entry"][0]["actions"][0]["role"] != "nullish":
        raise RuntimeError("Missing nullish path guard")
    if row["assumed_expression_calls"] != 1 or row["arguments"][0][0]["field"]["value"]["call"]["binding"]["export"] != "inspect":
        raise RuntimeError("Missing expression call assumption")
    run("--check-lean", "PROVEN_EQUIVALENT", initialization=True)
    (roots[1] / "parent.tsx").write_text(ORDERED.replace("flag ??", "flag ||"))
    run("--check-lean", "UNSUPPORTED", strict=True)
    for root in roots:
        (root / "parent.tsx").write_text(HANDLERS)
    proof = folder / "prop-links" / "callbacks.lean"
    handlers = run("--emit-lean", "PROVEN_EQUIVALENT", initialization=True)
    run("--check-lean", "PROVEN_EQUIVALENT", initialization=True)
    row, = handlers["binding"]["prop_links"]["analysis"]["matches"]
    if (row["closures"], row["deferred_calls"], row["assumed_expression_calls"]) != (2, 2, 0):
        raise RuntimeError("Deferred callbacks counted as render-time calls")
    fn = row["arguments"][0][0]["field"]["value"]["closure"]
    if len(fn["captures"]) != 3 or fn["arity"] != 1 or fn["name"] != "dispatch":
        raise RuntimeError("Incorrect callback environment")
    fn["captures"].append(fn["captures"][0])
    if proofs.is_valid(handlers):
        raise RuntimeError("Accepted duplicate capture")
    for change in [HANDLERS.replace("data.value", "data.other"), HANDLERS.replace("void invoke", "return invoke"),
                   HANDLERS.replace("function dispatch", "function changed")]:
        (roots[1] / "parent.tsx").write_text(change)
        run("--check-lean", "UNSUPPORTED", initialization=True)
    (roots[1] / "parent.tsx").write_text('export const pad = 42;\n' + HANDLERS)
    proof = folder / "prop-links" / "moved-callbacks.lean"
    moved = run("--emit-lean", "PROVEN_EQUIVALENT")
    row, = moved["binding"]["prop_links"]["analysis"]["matches"]
    if row["evaluation"] != "mapped_bindings" or row["closures"] != 2:
        raise RuntimeError("Missing mapped closure proof")
    for root in roots:
        (root / "parent.tsx").write_text(page.replace("title={title}", "title={title} run={function(){title()}}"))
    proof = folder / "prop-links" / "opaque-handler.lean"
    rejected = run("--emit-lean", "UNSUPPORTED", linked=True)
    row, = rejected["binding"]["prop_links"]["analysis"]["matches"]
    if row["deferred_calls"] != 1 or proof.exists():
        raise RuntimeError("Linked policy accepted deferred call")
    for index, expression in enumerate(["inspect(title)", "title"]):
        code = 'import {inspect} from "library";\n' + page.replace("title={title}", f"title={{{expression}}}")
        if index:
            code = code.replace("return <View", "const a=inspect(title); return <View")
        for root in roots:
            (root / "parent.tsx").write_text(code)
        proof = folder / "prop-links" / f"assumed-{index}.lean"
        rejected = run("--emit-lean", "UNSUPPORTED", linked=True)
        row, = rejected["binding"]["prop_links"]["analysis"]["matches"]
        if row["assumed_expression_calls"] != 1 or proof.exists():
            raise RuntimeError("Accepted assumed caller transition")
    for root in roots:
        (root / "state.ts").unlink()
        (root / "parent.tsx").write_text(single)
        (root / "extra.tsx").write_text('import {Button} from "./button.js"; export const escaped = Button;')
    proof = folder / "escape.lean"
    rejected = run("--emit-lean", "UNSUPPORTED", strict=True)
    scan = rejected["binding"]["prop_links"]["analysis"]
    if proof.exists() or scan["matches"][0]["evaluation"] != "from_bindings" or not all(scan["gaps"]):
        raise RuntimeError("Partial argument coverage accepted")
    run("--emit-lean", "UNSUPPORTED", flow=True)
    for root in roots:
        (root / "extra.tsx").unlink()
    changed = """import {Button as View} from "./button.js";
import {select} from "./store.js";
export function Panel({data, enabled = true}) {
    const current = select(data.item);
    if (!enabled) return null;
    const title = current.label;
    return data.visible && <View title={title}/>;
}
"""
    moved = changed.replace("enabled = true}", "enabled = true,}").replace("current", "item")
    for root, source in zip(roots, (changed, moved), strict=True):
        (root / "parent.tsx").write_text(source)
    proof = folder / "caller-flow.lean"
    flow = run("--emit-lean", "PROVEN_EQUIVALENT", flow=True)
    run("--check-lean", "PROVEN_EQUIVALENT", flow=True)
    run("--check-lean", "UNSUPPORTED", strict=True)
    row, = flow["binding"]["prop_links"]["analysis"]["matches"]
    if (row["evaluation"] != "caller_flow" or row["assumed_expression_calls"] != 1
            or row["entry"][0]["actions"] == row["entry"][1]["actions"]
            or b"Flow.Agree " not in proof.read_bytes().split(b"theorem checked0 : ")[1]):
        raise RuntimeError("Missing reaching definitions proof")
    row["entry"][0]["actions"][0]["operation"] = "fragment"
    if proofs.is_valid(flow):
        raise RuntimeError("Accepted an unmodeled effect in a closed path")
    for change in [moved.replace("item.label", "data.label"), moved.replace("!enabled", "enabled"),
                   moved.replace("./store.js", "./replaced.js"), moved.replace("true,", "false,"),
                   moved.replace("const title", "const extra = data.sideEffect; const title")]:
        (roots[1] / "parent.tsx").write_text(change)
        run("--check-lean", "UNSUPPORTED", flow=True)
    for root in roots:
        (root / "parent.tsx").write_text(BINDINGS)
    proof = folder / "bindings.lean"
    result = run("--emit-lean", "PROVEN_EQUIVALENT", flow=True)
    run("--check-lean", "PROVEN_EQUIVALENT", flow=True)
    run("--check-lean", "UNSUPPORTED", linked=True)
    row, = result["binding"]["prop_links"]["analysis"]["matches"]
    actions = row["entry"][0]["actions"]
    if (actions[0]["operation"]["hoist"]["asynchronous"] is not True
            or actions[2]["operation"]["iterate"]["slots"][1] is not None
            or b".iterate [some " not in proof.read_bytes()):
        raise RuntimeError("Missing iterator or declaration evidence")
    for edit in [BINDINGS.replace("return other", "return title"), BINDINGS.replace(",,", ","),
                 BINDINGS.replace(",,other", ",,...other"), BINDINGS.replace("[title", "[title = 0")]:
        (roots[1] / "parent.tsx").write_text(edit)
        run("--check-lean", "UNSUPPORTED", flow=True)
    original = ('import {send} from "library";\n' +
                BINDINGS.replace("bindings(data)", "bindings(data, spare)").replace("return other", "return send(other, data)"))
    candidate = original.replace("spare", "ignored")
    for root, source in zip(roots, (original, candidate), strict=True):
        (root / "parent.tsx").write_text(source)
    proof = folder / "captures.lean"
    result = run("--emit-lean", "PROVEN_EQUIVALENT", flow=True)
    run("--check-lean", "PROVEN_EQUIVALENT", flow=True)
    row, = result["binding"]["prop_links"]["analysis"]["matches"]
    left, right = row.pop("capture_layout")
    if proofs.is_valid(result):
        raise RuntimeError("Accepted a hoist without capture evidence")
    row["capture_layout"] = [left, right]
    if (left["locals"][0]["slot"] == right["locals"][0]["slot"]
            or left["functions"][0]["captures"][0]["target"]["imported"]["export"] != "send"
            or [origin["kind"] for origin in left["locals"]] != ["constant", "parameter"]
            or b"Captures.Agree" not in proof.read_bytes() or b"Flow.Agree" not in proof.read_bytes()):
        raise RuntimeError("Missing relocated cell, import or declaration proof")
    left["functions"][0]["captures"][0]["target"] = {"local": [1, 2], "global": "send"}
    if proofs.is_valid(result):
        raise RuntimeError("Accepted conflicting capture targets")
    for edit in [candidate.replace("data, ignored", "ignored, data"), candidate.replace("library", "other"),
                 candidate.replace("{send}", "{other as send}"), candidate.replace(",,other", ",other,")]:
        (roots[1] / "parent.tsx").write_text(edit)
        report = run("--check-lean", "UNSUPPORTED", flow=True)
        if any("capture_layout" in m for m in report["binding"]["prop_links"]["analysis"]["matches"]):
            raise RuntimeError("Accepted changed capture origin")
    for root in roots:
        (root / "parent.tsx").write_text(EXPRESSIONS)
    proof = folder / "expressions.lean"
    result = run("--emit-lean", "PROVEN_EQUIVALENT", flow=True)
    run("--check-lean", "PROVEN_EQUIVALENT", flow=True)
    row, = result["binding"]["prop_links"]["analysis"]["matches"]
    if (row["assumed_expression_calls"], row["deferred_calls"], row["allocation_only"], row["assumed_coercions"]) != (3, 1, 1, 3):
        raise RuntimeError("Incorrect call or conversion policy")
    row["arguments"][0][0]["field"]["key"] = "ref"
    if proofs.is_valid(result):
        raise RuntimeError("Accepted a reserved key on the selected component")
    for marker in (b".interpolate", b".strictNotEqual", b".optionalGet", b".method", b".allocation", b".globalBoolean", b".multiply"):
        if marker not in proof.read_bytes().split(b"private def input0")[1]:
            raise RuntimeError("Operation missing from Lean inputs")
    run("--check-lean", "UNSUPPORTED", linked=True)
    for before, after in [("left === right", "left !== right"), ("data.format", "data.other"),
                          ("left?.disabled", "left.disabled"), ("|", ":"), ("data.stop()", "data.other()")]:
        (roots[1] / "parent.tsx").write_text(EXPRESSIONS.replace(before, after))
        run("--check-lean", "UNSUPPORTED", flow=True)
    statements = """import {Button as View} from "./button.js";
import {read, useEffect} from "./store.js";
const label = "current";
export function Panel(data) {
    function onChange() { return data.update(label) }
    const current = read();
    data.observe(current);
    useEffect(function subscribe() { data.watch(current); }, [current]);
    return <View title={current.title} onChange={onChange}/>;
}
"""
    shifted = statements.replace("const label", "export const version = 2; const label")
    for root, source in zip(roots, (statements, shifted), strict=True):
        (root / "parent.tsx").write_text(source)
    proof = folder / "ordered-statements.lean"
    result = run("--emit-lean", "PROVEN_EQUIVALENT", flow=True)
    run("--check-lean", "PROVEN_EQUIVALENT", flow=True)
    row, = result["binding"]["prop_links"]["analysis"]["matches"]
    if ("flow_blocker" in row or row["assumed_expression_calls"] != 2
            or [a["role"] for a in row["entry"][0]["actions"]][:4] != ["declaration", "declaration", "effect", "effect"]
            or not all(site["entry_status"] == {"kind": "planned"} for site in row["sites"])):
        raise RuntimeError("Ordered statement evidence missing")
    row["flow_blocker"] = "missing_entry"
    if proofs.is_valid(result):
        raise RuntimeError("Contradictory caller flow result")
    for before, after in [("data.observe", "data.changed"), ("current = read()", "current = data"),
                          ("data.watch", "data.other"), ('"current"', '"previous"'),
                          ("data.observe(current);", ""), ("./store.js", "./replaced.js")]:
        (roots[1] / "parent.tsx").write_text(shifted.replace(before, after))
        report = run("--check-lean", "UNSUPPORTED", flow=True)
        blocked, = report["binding"]["prop_links"]["analysis"]["matches"]
        if not blocked.get("flow_blocker") or "flow" in blocked:
            raise RuntimeError("Missing caller flow blocker")
    print("Checked earlier statement effects, live import calls and stable module captures")
    print("Checked methods, comparisons, optional getters, templates, live globals and deferred allocations")
    print("Checked captures across changed callers, parameter order, live imports and shifted slots")
    print("Checked iterator steps, abrupt completion, close and hoisted function allocation")
    print("Checked changed caller flow, incoming definitions, guards, earlier effects and live imports")
    print("Checked deferred closure creation, live captures, callback completion, linked initializer calls, binding initialization, caller entry, fragment restrictions, JSX argument plans, proxy traces, React pass-through, changed reads, escapes and strict proof integrity")
