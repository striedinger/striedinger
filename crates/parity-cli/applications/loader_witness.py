import json
from pathlib import Path
import shutil
import subprocess
import tempfile
from time import monotonic

from csp_runtime import pin
from csp_witness import NODE
from home_gate import CANDIDATE, HERE, ORIGINAL, ROOT, digest, git, write


REACT = "0b5529981841afa1b58c76ba85c29bb681ff5f07cd8cde6a10b967d3915b8e1c"
WASM = "105c3bed22d457e43e3d1c3c1c6959fda62a8fe06f0fc8a985303c3a2be72232"
ANALYSIS = "b63c9ea0a4dd58bb86d4c69a98fed60fb07517fdc09411ad8859fb4a2a49a7b0"
SOURCES = "fa96bef6dd02bb3111796d5bddd665e9b2a22ce6e15fbdb96f384c36f184eea4"
HARNESS = HERE / "loader-witness.mjs.fixture"
IMPORTS = """
const {parseSync} = require("oxc-parser");
const pairs = JSON.parse(require("node:fs").readFileSync(0, "utf8"));
const requests = pairs.map(({path, sources}) => sources.flatMap(source => {
    const result = parseSync(path, source, {sourceType:"module"});
    if (result.errors.length) throw Error("Invalid emitted module");
    return result.module.staticImports.map(item => [
        item.moduleRequest.value,
        item.entries.map(({importName}) => importName.name ?? (importName.kind === "Default" ? "default" : null))
    ]);
}));
console.log(JSON.stringify(requests));
"""


def groups(report):
    analysis = report["loader_checks"]["analysis"]
    if analysis["truncated"] or pin(analysis) != ANALYSIS:
        raise ValueError("Unexpected loader sites")
    by_path = {}
    for match in analysis["matches"]:
        by_path.setdefault(match["path"], []).append(match)
    rows = [row for row in report["changes"] if row["runtime_path"] in by_path]
    if (pin([[row[k] for k in ("paths", "source_sha256", "emitted_sha256")] for row in rows]) != SOURCES
            or [row["runtime_path"] for row in rows] != sorted(by_path)):
        raise ValueError("Unexpected loader modules")
    return rows, by_path


def compile_views(root, report, rows, index):
    files = []
    ref = (ORIGINAL, CANDIDATE)[index]
    for row in rows:
        path = row["paths"][index]
        source = git("cat-file", "blob", ref + ":apps/web/" + path)
        if digest(source) != row["source_sha256"][index]:
            raise ValueError("Unreviewed loader input")
        files.append("source/" + path)
        write(root / files[-1], source.decode())
    write(root / "config.json", json.dumps({"files": files, "compilerOptions": report["compiler"]["options"]}))
    subprocess.run(["pnpm", "exec", "tsc", "-p", root / "config.json"], cwd=ROOT,
                   stdout=subprocess.PIPE, check=True, timeout=60)
    outputs = {}
    for row in rows:
        path = row["runtime_path"]
        raw = (root / "out" / path).read_bytes()
        if digest(raw) != row["emitted_sha256"][index]:
            raise ValueError("Unexpected loader bytes")
        outputs[path] = raw.decode()
    return outputs


def execute(pairs):
    if not 0 < len(pairs) <= 32 or any(len(pair["sources"]) != 2 or any(
            "\0" in text or len(text.encode()) > 65536 for text in pair["sources"]) for pair in pairs):
        raise ValueError("Invalid loader input")
    limits = ["/usr/bin/prlimit", "--cpu=6", "--as=4294967296", "--nofile=128", "--",
              shutil.which("node"), "--max-old-space-size=96"]
    parsed = subprocess.run([*limits, "-e", IMPORTS], input=json.dumps(pairs).encode(), cwd=ROOT, env={},
                            check=True, capture_output=True, timeout=10)
    if parsed.stderr:
        raise ValueError("Unexpected parser output")
    work = [dict(pair, requests=items) for pair, items in zip(pairs, json.loads(parsed.stdout), strict=True)]
    data = json.dumps({"react": REACT, "wasm": WASM, "pairs": work}, ensure_ascii=False).encode()
    if len(data) > 1024 * 1024:
        raise ValueError("Loader byte budget exceeded")
    command = [*limits, "--disable-wasm-trap-handler", "--permission", "--allow-fs-read=" + str(ROOT / "node_modules"),
               "--allow-fs-read=" + str(ROOT / "package.json"), "--input-type=module", "-e", HARNESS.read_text()]
    proc = subprocess.run(command, input=data, cwd=ROOT, env={}, capture_output=True, check=True, timeout=10)
    result = json.loads(proc.stdout)
    if proc.stderr or result["node"] != NODE or result["react"] != REACT or result["wasm"] != WASM:
        raise ValueError("Unexpected loader host")
    return result["observations"]


def validate(by_path, observations):
    if [item["path"] for item in observations] != sorted(by_path):
        raise ValueError("Missing or duplicate loader observations")
    for item in observations:
        matches = by_path[item["path"]]
        if (not matches or any(match["emitted_sha256"] != item["emitted_sha256"] for match in matches)
                or any([s["kind"] for s in match["sites"]] != ["then", "await"] for match in matches)
                or item["runs"] != [["constructed"] * len(matches), ["TypeError"] * len(matches)]):
            raise ValueError("Mismatched loader registration trace")


def observe_loaders(report):
    start = monotonic()
    rows, by_path = groups(report)
    with tempfile.TemporaryDirectory() as tmp:
        outputs = [compile_views(Path(tmp) / str(i), report, rows, i) for i in range(2)]
    observations = execute([{"path": path, "sources": [tree[path] for tree in outputs]} for path in sorted(by_path)])
    validate(by_path, observations)
    return {
        "schema_version": "parity.loader-registration.v1", "status": "NOT_EQUIVALENT",
        "scope": "Separate synthetic dependency contract. No default coverage, rendering, loader invocation or visitor claim.",
        "input_domain": "Evaluate each raw emitted ESM module in a fresh QuickJS guest per side. Provide the same union of imports. Each placeholder binding is an empty array except the delegating React.lazy adapter.",
        "observable_equivalence": "Same ordered success or TypeError using the stored React lazy callback as newTarget of Reflect.construct(Object, [], callback).",
        "trusted_computing_base": ["Git and historical source pins", "TypeScript emission and Oxc import extraction",
                                   "Node, QuickJS Wasm, production React lazy descriptor shape and controlled module bindings"],
        "resource_budget": {"node_processes": 2, "per_process_seconds": 10, "cpu_seconds": 6, "address_space_mib": 4096, "node_heap_mib": 96,
                            "pairs": 32, "bytes": 1048576, "imports_per_pair": 64, "registrations_per_side": 8,
                            "guest_heap_mib": 8, "guest_stack_kib": 256, "interrupts_per_guest": 128},
        "origin": report["origin"], "snapshot_sha256": report["snapshot_sha256"], "compiler": report["compiler"],
        "node": NODE, "wasm_sha256": WASM, "react_sha256": REACT, "harness_sha256": digest(HARNESS.read_bytes()),
        "parser_sha256": digest(IMPORTS.encode()), "loader_analysis_sha256": ANALYSIS, "source_pairs_sha256": SOURCES,
        "observations": observations, "wall_s": monotonic() - start,
    }
