import argparse
import json
from pathlib import Path
import subprocess

from browser_scale import ROUTINE, SOURCE
from check import module_schema
from home_gate import CANDIDATE, ORIGINAL, ROOT, digest, git, write
from home_verdict import store


COLOR = "app/[locale]/tools/_tools/design/shared/color.ts"
PINS = {
    ORIGINAL: ("fb55b3bdb579eb638a6e48f517b897cd13362b26321b34f8ada33037da1da5d0",
               "96c83acb6d330469346ec8528baa6afbd5c8d33335b8066597a71cf17f365a85"),
    CANDIDATE: (SOURCE, "fbd793f2d23edcb21e1959d6b44c49849718143ea7f25fdbc14c23ea4cd8d6d5")
}
PUBLIC = ["getDecimalRatio", "getMegapixels", "getOrientation", "getScreenDensity",
          "isValidSize", "scaleToHeight", "scaleToWidth"]
PRODUCT = "(width * ratio.height) / ratio.width"
SWAP = "(ratio.height * width) / ratio.width"
DIVIDE = "(width / ratio.width) * ratio.height"
FLAGS = ["--assume-stable-math", "--assume-immutable-records"]
BINARY = ROOT / "target/release/parity"


def load(ref):
    files = [git("cat-file", "blob", f"{ref}:apps/web/{name}") for name in (ROUTINE, COLOR)]
    if tuple(map(digest, files)) != PINS[ref]:
        raise RuntimeError("Unreviewed calculator source")
    return tuple(data.decode() for data in files)


def change(text, old, new):
    if text.count(old) != 1:
        raise RuntimeError("Missing or ambiguous edit")
    return text.replace(old, new)


def project(folder, sources, variant):
    consumer, provider = sources
    kept = {}
    for path, source, names in ((ROUTINE, consumer, PUBLIC), (COLOR, provider, ["roundTo"])):
        spans = []
        if path == ROUTINE:
            start = source.index("const maximumDecimals = 4;")
            spans = [(0, source.index("export const commonRatios")), (start, source.index(";", start) + 1)]
        for name in names:
            start = source.index("export function " + name + "(")
            spans.append((start, source.index("\n}", start) + 2))
        spans.sort()
        text = "\n\n".join(source[a:b] for a, b in spans) + "\n"
        kept[path] = [[len(source[:a].encode()), len(source[:b].encode())] for a, b in spans]
        if path == ROUTINE and variant in ("swap", "divide"):
            text = change(text, PRODUCT, SWAP if variant == "swap" else DIVIDE)
        if path == COLOR and variant == "swap":
            text = change(text, "value * factor", "factor * value")
        if path == COLOR and variant == "floor":
            text = change(text, "Math.round(", "Math.floor(")
        write(folder / variant / path, text)
    write(folder / variant / "tsconfig.json", '{"compilerOptions":{"moduleResolution":"bundler"}}')
    return kept


def linked(folder, variant, validator):
    code = int(variant == "divide")
    proc = subprocess.run([BINARY, "project", "baseline", variant, *FLAGS], cwd=folder,
                          capture_output=True, timeout=90)
    result = json.loads(proc.stdout)
    validator.validate(result)
    store(folder / (variant + ".json"), result)
    status = "NOT_EQUIVALENT" if code else "SOLVER_VERIFIED"
    if (proc.returncode != code or result["status"] != status or result["coverage"]["unresolved"]
            or result["coverage"]["observations"] != 13):
        raise RuntimeError(("Unexpected project result", variant))
    caller, helper = result["files"]
    edge = {"export": "roundTo", "local": "roundTo", "module": COLOR[:-3] + ".js"}
    if (caller["imports"] != [[edge], [edge]] or caller["path"] != ROUTINE[:-3] + ".js"
            or helper["path"] != edge["module"]):
        raise RuntimeError("Missing project link")
    entries = caller["module"]["entries"] + helper["module"]["entries"]
    if [e["name"] for e in entries] != PUBLIC + ["roundTo"]:
        raise RuntimeError("Incomplete export selection")
    changes = []
    witnesses = []
    for entry in entries:
        for obs in entry["observations"]:
            name = entry["name"]
            if not obs["structural_identity"]:
                changes.append(name)
            if (obs["domain_source"] != "default" or "same deterministic" not in str(obs["assumptions"])
                    or "stable-math-v1" not in str(obs["limitations"])):
                raise RuntimeError("Unreported math contract")
            if code and name == "scaleToWidth" and obs["observation_path"] == ["height"]:
                if obs["status"] != status or "Node" not in obs["counterexamples"][0]["replay"]:
                    raise RuntimeError("Missing divide-first replay")
                witnesses = obs["counterexamples"]
            elif obs["status"] != "SOLVER_VERIFIED" or obs["evidence_kind"] != "z3-unsat":
                raise RuntimeError("Missing SMT evidence")
    expected = {"historical": [], "swap": ["getDecimalRatio", "getMegapixels", "scaleToWidth", "roundTo"],
                "divide": ["scaleToWidth"]}
    if changes != expected[variant] or bool(witnesses) != bool(code):
        raise RuntimeError("Lost a transitive arithmetic change")
    return {"status": status, "duration_ms": result["duration_ms"], "coverage": result["coverage"],
            "changed_ir": changes, "witness_count": len(witnesses)}


def replay(folder, variants):
    config = {"compilerOptions": {"target": "ES2022", "module": "commonjs", "strict": True,
                                  "types": [], "rootDir": ".", "outDir": "out"},
              "files": [variant + "/" + name for variant in variants for name in (ROUTINE, COLOR)]}
    write(folder / "compile.json", json.dumps(config))
    subprocess.run(["pnpm", "exec", "tsc", "--project", folder / "compile.json"], cwd=ROOT,
                   check=True, timeout=60)
    write(folder / "out/package.json", '{"type":"commonjs"}')
    script = """
const observed = {};
for (const variant of VARIANTS) {
    const calculator = require("./out/" + variant + "/MODULE");
    const ratio = Object.freeze(Object.assign(Object.create(null), {width: 3, height: 5}));
    observed[variant] = [
        calculator.scaleToWidth(ratio, 3.3).height,
        calculator.getDecimalRatio(2, 3),
        calculator.getMegapixels(1366, 768),
        calculator.getScreenDensity(3, 4, 5).pixelsPerInch
    ];
}
process.stdout.write(JSON.stringify(observed));
""".replace("VARIANTS", json.dumps(variants)).replace("MODULE", ROUTINE[:-3] + ".js")
    write(folder / "replay.cjs", script)
    expected = dict.fromkeys(variants, [6, 0.6667, 1.05, 1])
    expected.update(divide=[5, 0.6667, 1.05, 1], floor=[6, 0.6666, 1.04, 1])
    results = {}
    for engine in ("node", "bun"):
        actual = json.loads(subprocess.check_output(["timeout", "10", engine, "replay.cjs"], cwd=folder))
        if actual != expected:
            raise RuntimeError(("Unexpected source replay", engine, actual))
        version = subprocess.check_output([engine, "--version"], text=True, timeout=5).strip()
        results[engine] = {"version": version, "observations": actual}
    return {"scope": "TESTED_ONLY", "ordered_outputs": ["scaledHeight", "decimalRatio", "megapixels",
                                                        "pixelsPerInch"], "engines": results}


def run(folder):
    folder.mkdir(parents=True)
    baseline, candidate = load(ORIGINAL), load(CANDIDATE)
    variants = ["baseline", "historical", "swap", "divide", "floor"]
    slices = {v: project(folder, baseline if v == "baseline" else candidate, v) for v in variants}
    validator = module_schema()[2]
    checks = {v: linked(folder, v, validator) for v in ("historical", "swap", "divide")}
    report = {"schema_version": "parity.calculator-products.v1", "pins": PINS,
              "files": [ROUTINE, COLOR], "baseline": ORIGINAL, "candidate": CANDIDATE,
              "source_byte_ranges_before_edits": slices, "flags": FLAGS, "exports": PUBLIC,
              "scope": "Conditional return observations on two reviewed declaration slices. Assumes initialized stable bindings. Excludes surrounding modules, effects, UI and all omitted exports.",
              "checks": checks, "replay": replay(folder, variants)}
    store(folder / "summary.json", report)
    print(json.dumps(checks, indent=2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", required=True, type=Path)
    run(parser.parse_args().output.resolve())
