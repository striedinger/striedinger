from copy import deepcopy
import hashlib
import json
import subprocess

from pr_gate import validators


ORACLE = """
const observed = {};
try {
  Reflect.construct(function Empty(){}, [], read);
  observed.constructible = true;
} catch (error) {
  if (error.name !== 'TypeError') throw error;
  observed.constructible = false;
}
let result;
try {
  result = read(null);
} catch (error) {
  if (error.name !== 'TypeError') throw error;
  observed.completion = "throw_type_error";
}
if (result instanceof Promise) {
  try {
    await result;
  } catch (error) {
    if (error.name !== 'TypeError') throw error;
    observed.completion = "reject_type_error";
  }
}
console.log(JSON.stringify(observed));
"""


def check_exports(cli, folder, compile_views):
    root = folder / "async-export"
    paths = [root / side for side in ("before", "after")]
    cases = {
        "parameter": "input.get(danger())",
        "global": "service.api.load(input)",
        "optional": "input?.get()",
    }
    files = []
    for path, prefix in zip(paths, ["async ", ""]):
        path.mkdir(parents=True)
        for name, expr in cases.items():
            target = path / (name + ".ts")
            target.write_text(f'function danger(){{throw Error("unreachable")}} export {prefix}function read(input: object){{return {expr}}}')
            files.append(target)
    validators_by_name = validators()
    compile_views(root, files)
    emitted = [root / "output" / path.name for path in paths]
    expected = {}
    for name in cases:
        for i, path in enumerate(emitted):
            source = (path / (name + ".js")).read_bytes()
            driver = root / "oracle.mjs"
            driver.write_bytes(b"const service = null;\n" + source + ORACLE.encode())
            for runtime in (["node", "--permission", "--allow-fs-read=" + str(driver)], ["bun", "--no-install"]):
                output = subprocess.check_output([*runtime, driver], timeout=10)
                result = json.loads(output)
                if expected.setdefault((name, i), result) != result:
                    raise RuntimeError((name, runtime, result))
    for schema, args, roots in [("changes", ["changes"], emitted),
                                ("runtime", ["emission", "--runtime"], paths),
                                ("runtime", ["emission", "--runtime"], paths[::-1])]:
        run = subprocess.run([cli, *args, *roots], capture_output=True, timeout=45)
        report = json.loads(run.stdout)
        validator = validators_by_name[schema]
        validator.validate(report)
        if run.returncode != 1 or report["coverage"]["different"] != len(cases) or report["coverage"]["unresolved"]:
            raise RuntimeError(report["coverage"])
        changes = report.get("selector_evidence", report)
        if changes["semantic_model"] != "selector-exports-v1" or changes["resource_usage"]["solver_invocations"]:
            raise RuntimeError(changes["resource_usage"])
        side = int(roots == paths[::-1])
        for row in changes["changes"]:
            name = row["paths"][0].split(".")[0]
            entry, = row["obligations"]
            witness, = entry["counterexamples"]
            if (entry["kind"] != "async_export" or entry["export"]["async_side"] != side
                    or witness["original"] != expected[name, side] or witness["candidate"] != expected[name, 1 - side]):
                raise RuntimeError(entry)
            for i, digest in enumerate(row["sha256"]):
                raw = (emitted[i ^ side] / (name + ".js")).read_bytes()
                if hashlib.sha256(raw).hexdigest() != digest:
                    raise RuntimeError("Oracle emission differs from verified source")
        bad = deepcopy(report)
        item = bad.get("selector_evidence", bad)["changes"][0]["obligations"][0]
        item["export"]["async_side"] = 1 - side
        if validator.is_valid(bad):
            raise RuntimeError("Reversed async witness accepted")
        item["export"]["async_side"] = side
        item["counterexamples"].clear()
        if validator.is_valid(bad):
            raise RuntimeError("Missing async witness accepted")
    print("Checked exported function construction and throw versus rejection on TypeScript output in Node and Bun")
