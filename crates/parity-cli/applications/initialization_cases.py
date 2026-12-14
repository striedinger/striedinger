from copy import deepcopy
from hashlib import sha256
import json
from pathlib import Path
import subprocess

from jsonschema import Draft202012Validator, ValidationError
from referencing import Registry, Resource
from pr_gate import verify_results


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
        for side in (0, 1):
            blob = outputs[side][module["path"]]
            if (sha256(blob).hexdigest() != module["emitted_sha256"][side]
                    or sha256(blob[module["body_start"][side]:]).hexdigest() != module["body_sha256"]):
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
