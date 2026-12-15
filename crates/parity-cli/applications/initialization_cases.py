from copy import deepcopy
from hashlib import sha256
import json
from pathlib import Path
import subprocess

from jsonschema import Draft202012Validator, ValidationError
from referencing import Registry, Resource
from pr_gate import verify_binding_sites, verify_results


STATE = """globalThis.trace.push("state");
export let value = 2;
export function inc() { ++value; }
"""
BRIDGE = """export { value as live, inc } from "./state.mjs";
globalThis.trace.push("bridge");
"""
COLD = "export function spare() { throw 0; }"
BEFORE = 'import { live, inc } from "./bridge.mjs";'
AFTER = """import { spare } from "./cold.mjs";
import { inc } from "./bridge.mjs";
import { value as live } from "./state.mjs";"""
BODY = """
globalThis.trace.push(live);
inc();
export function read() { return live; }
"""
DRIVER = """globalThis.trace = [];
try {
    const entry = await import("./out/entry.mjs");
    globalThis.trace.push(entry.read());
} catch (error) {
    globalThis.trace.push(error.name);
}
console.log(JSON.stringify(globalThis.trace));
"""


def validate_graph(report, outputs, validator):
    validator.validate(report)
    modules = report["graph"]["modules"]
    paths = [m["path"] for m in modules]
    if paths != sorted(outputs[0]) or paths != sorted(outputs[1]):
        raise ValueError("Module manifest mismatch")
    for i, module in enumerate(modules):
        a, b = module["records"]
        if a["imports"] != b["imports"] or a["exports"] != b["exports"]:
            raise ValueError("Inconsistent live bindings")
        relocation = module.get("relocation")
        if relocation:
            verify_binding_sites(relocation["closed"], modules, module)
            if relocation["candidate_body_sha256"] == module["body_sha256"]:
                raise ValueError("Unchanged body with relocation")
        for side in (0, 1):
            expected = relocation["candidate_body_sha256"] if side and relocation else module["body_sha256"]
            blob = outputs[side][module["path"]]
            if (sha256(blob).hexdigest() != module["emitted_sha256"][side]
                    or sha256(blob[module["body_start"][side]:]).hexdigest() != expected):
                raise ValueError("Emitted digest mismatch")
            order = []
            active = set()

            def visit(index):
                if index in order:
                    return
                if index in active or index >= len(modules):
                    raise ValueError("Invalid request")
                active.add(index)
                for child in modules[index]["records"][side]["requests"]:
                    visit(child)
                active.remove(index)
                order.append(index)

            visit(i)
            if (module["postorder"][side] != order
                    or module["evaluation"] != [k for k in order if not modules[k]["inert"]]):
                raise ValueError("Incorrect schedule")


def check_initialization(cli, folder, emission):
    schema = json.loads(Path(__file__).parents[1].joinpath("initialization.schema.json").read_bytes())
    Draft202012Validator.check_schema(schema)
    registry = Registry().with_resource(emission["$id"], Resource.from_contents(emission))
    validator = Draft202012Validator(schema, registry=registry)
    check_record_links(cli, folder, emission, validator)

    def build(label, prefix, state=STATE, cold=COLD, expected=None):
        base = folder / "initialization" / label
        source = base / "source"
        source.mkdir(parents=True)
        for name, code in (("bridge", BRIDGE), ("state", state), ("cold", cold), ("entry", prefix + BODY)):
            (source / f"{name}.mts").write_text(code)
        config = base / "config.json"
        config.write_text(json.dumps({"include": ["source/*.mts"],
                                      "compilerOptions": emission["properties"]["compiler"]["const"]["options"]}))
        subprocess.run(["pnpm", "exec", "tsc", "-p", config], check=True, timeout=60)
        driver = base / "driver.mjs"
        driver.write_text(DRIVER)
        for engine in ("node", "bun"):
            result = json.loads(subprocess.check_output([engine, driver], timeout=20))
            if result != (expected or ["state", "bridge", 2, 3]):
                raise RuntimeError((label, engine, result))
        return source, {f.name: f.read_bytes() for f in (base / "out").glob("*.mjs")}

    def compare(a, b, success):
        p = subprocess.run([cli, "emission", "--closed-esm", a[0], b[0], "--format", "json"],
                           capture_output=True, timeout=60)
        report = json.loads(p.stdout)
        validator.validate(report)
        if success:
            if p.returncode or report["coverage"] != {"changed_modules": 1, "entries": 4, "unresolved": 0}:
                raise RuntimeError(report)
            validate_graph(report, [a[1], b[1]], validator)
        elif p.returncode != 2 or report["status"] != "UNSUPPORTED":
            raise RuntimeError(report)
        return report

    before = build("before", BEFORE)
    after = build("after", AFTER)
    good = compare(before, after, True)
    compare(after, before, True)
    check_tampering(good, [before[1], after[1]], validator)
    default = subprocess.run([cli, "emission", "--runtime", before[0], after[0]],
                             capture_output=True, timeout=60)
    observed = json.loads(default.stdout)
    verify_results(observed, default.returncode)
    if (default.returncode != 1 or observed["evidence_kind"] != "runtime_loading_replay"
            or observed["changes"][0]["replay"]["denied"] != "./cold.mjs"):
        raise RuntimeError("Closed host leaked into the default model")
    effect = 'globalThis.trace.push("loaded");\n' + COLD
    compare(build("effect-before", BEFORE, cold=effect),
            build("effect-after", AFTER, cold=effect, expected=["loaded", "state", "bridge", 2, 3]), False)
    throwing = 'globalThis.trace.push("state"); throw new RangeError();\n' + STATE
    compare(build("throw-before", BEFORE, state=throwing, expected=["state", "RangeError"]),
            build("throw-after", AFTER, state=throwing, expected=["state", "RangeError"]), True)
    print("Verified closed ESM schedules, live mutations, abrupt effects and host isolation on Node and Bun")


def check_tampering(report, outputs, validator):
    for path, value in (
            (("rule", "checked_during_emission"), True),
            (("rule", "sha256"), "0" * 64),
            (("graph", "modules", 2, "postorder", 0), [0, 3, 2]),
            (("graph", "modules", 2, "records", 1, "imports", "live", "module"), 1),
            (("graph", "modules", 2, "body_start", 0), 0),
            (("graph", "modules", 2, "records", 1, "requests"), [2]),
            (("graph", "modules", 1, "inert"), False)):
        changed = deepcopy(report)
        obj = changed
        for key in path[:-1]:
            obj = obj[key]
        obj[path[-1]] = value
        try:
            validate_graph(changed, outputs, validator)
        except (ValueError, ValidationError):
            continue
        raise RuntimeError(path)


def check_record_links(cli, folder, emission, validator):
    pair = []
    for side, pattern in enumerate(('({ x = 7, ...rest }) {', '(obj) { const { x = 7, ...rest } = obj;')):
        base = folder / "record-links" / str(side)
        src = base / "source"
        src.mkdir(parents=True)
        (src / "index.mts").write_text('import {record as build} from "./alias.mjs";'
                                       'function view' + pattern + 'return [x,rest,arguments[0]];}'
                                       'export function run(read, which){return view(build(read, which));}')
        (src / "alias.mts").write_text('export {make as record} from "./make.mjs";')
        (src / "make.mts").write_text('export function make(read, which){return which ?'
                                      '{x:read(), a:1, b:2} : {b:2, x:read(), a:1};}')
        config = base / "tsconfig.json"
        config.write_text(json.dumps({"include": ["source/*.mts"],
                                      "compilerOptions": emission["properties"]["compiler"]["const"]["options"]}))
        subprocess.run(["pnpm", "exec", "tsc", "-p", config], check=True, timeout=60)
        pair.append((src, {p.name: p.read_bytes() for p in (base / "out").glob("*.mjs")}))
        driver = base / "driver.mjs"
        driver.write_text("""
import assert from "node:assert/strict";
import {run} from "./out/index.mjs";
const sentinel = {};
const revoked = Proxy.revocable({}, {});
revoked.revoke();
Object.defineProperty(Object.prototype, "x", {configurable:true, get(){throw sentinel}});
try {
  for (const which of [true,false]) {
    for (const value of [undefined, false, null, NaN, -0, 2n, Symbol(), sentinel, revoked.proxy]) {
      let reads = 0;
      const [x, rest, obj] = run(() => { reads++; return value }, which);
      assert.equal(reads, 1);
      assert(Object.is(x, value === undefined ? 7 : value));
      assert(Object.is(obj.x, value));
      assert.notEqual(rest, obj);
      assert.deepEqual(Reflect.ownKeys(rest), which ? ["a","b"] : ["b","a"]);
      assert.throws(() => run(() => {throw sentinel}, which), e => e === sentinel);
    }
  }
} finally {
  delete Object.prototype.x;
}
""")
        for engine in ("node", "bun"):
            subprocess.run([engine, driver], check=True, timeout=15)

    for left, right in (pair, pair[::-1]):
        roots = [left[0], right[0]]
        p = subprocess.run([cli, "emission", "--runtime", *roots], capture_output=True, timeout=60)
        isolated = json.loads(p.stdout)
        verify_results(isolated, p.returncode)
        if p.returncode != 2 or isolated["status"] != "UNSUPPORTED":
            raise RuntimeError("Imported factory trusted without a closed graph")
        p = subprocess.run([cli, "emission", "--closed-esm", *roots], check=True, capture_output=True, timeout=60)
        report = json.loads(p.stdout)
        outputs = [left[1], right[1]]
        validate_graph(report, outputs, validator)
        consumer = report["graph"]["modules"][1]
        sites = consumer["relocation"]["closed"]["sites"]
        for source, side in zip(outputs, sites, strict=True):
            site, = side
            producer = site["producer"]
            spans = producer["literals"]
            if (producer["import"] != {"module": 2, "local": "build"} or producer["name"] != "make"
                    or site["keys"] != ["a", "b", "x"] or len(spans) != 2
                    or any(not source["make.mjs"][slice(*span)].startswith(b"{") for span in spans)):
                raise ValueError("Wrong provider evidence")
        for field in ("module", "hash", "rule", "range"):
            bad = deepcopy(report)
            relocation = bad["graph"]["modules"][1]["relocation"]
            entry = relocation["closed"]["sites"][0][0]["producer"]
            if field == "module":
                entry["import"]["module"] = 0
            elif field == "hash":
                relocation["candidate_body_sha256"] = "0" * 64
            elif field == "rule":
                del bad["closed_binding_rule"]
            else:
                entry["literals"][0][0] += 1
            try:
                validate_graph(bad, outputs, validator)
            except (ValueError, ValidationError):
                continue
            raise RuntimeError(f"Accepted altered closed graph {field}")
    print("Checked imported record factories, branch order, abrupt evaluation and open-host rejection")
