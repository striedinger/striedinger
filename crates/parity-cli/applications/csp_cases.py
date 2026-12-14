from copy import deepcopy
import json
import subprocess

from jsonschema import Draft202012Validator

from browser_cases import reject
from csp_route import execute, grouped_witness
from csp_runtime import CLIENT, HERE, ROUTE
from csp_witness import HOSTS, LINE, approved, attribute, combinations, observe, select
from csp_traces import compare, parse, plan
from home_evidence import matched_site
from home_gate import ROOT, digest
from home_verdict import validators


def check_csp(cli, folder):
    check_counterfactuals(folder)
    check_stderr(cli, folder)
    schedule = plan()
    sequences = schedule["sequences"]
    bound = schedule["complete"]
    if (bound != 584 or len({tuple(s) for s in sequences[:bound]}) != bound
            or sum(map(len, sequences[:bound])) != 1672 or schedule["subscriber"] != 586):
        raise RuntimeError("Missing CSP traces")
    inputs = folder / "csp-handler.js"
    inputs.write_text("""
import { count } from "../../lib/count"
export async function POST(request) {
    const value = count()
    console.warn("step", value)
    return new Response(String(value), {headers: {"test": String(Date.now())}})
}
""")
    counter = folder / "csp-count.js"
    counter.write_text("let n = 0; export function count(){return ++n}")
    sample = dict(schedule, sequences=[["legacy", "expiry"], ["legacy"]], subscriber=1)
    harness = (HERE / "csp.mjs.fixture").read_bytes()
    result = execute(folder / "csp", {ROUTE: inputs, "lib/count.js": counter}, sample, harness)
    (first, second), (fresh,) = result["results"]
    if (first["body"] != "MQ==" or second["body"] != "Mg==" or first["headers"] == second["headers"]
            or first["warnings"] or dict(first, warnings=[["step", 1]]) != fresh
            or first["stderr_base64"] != "c3RlcCAxCg=="):
        raise RuntimeError(result)
    for raw in (b"", b"\x1e\x1e\x1eunexpected", b"\x1e\x1e\x1e\x1e"):
        reject(parse, b"{}", raw, sample)
    rows = [[first for _ in actions] for actions in sequences]
    side = {"node": result["node"], "results": rows}
    other = deepcopy(side)
    reject(compare, sample, [side, other])
    reject(compare, schedule, [side, dict(other, results=rows[:-1])])
    reject(compare, schedule, [side, dict(other, node="unknown")])
    if compare(schedule, [side, other]) != {"status": "BOUNDED_EQUIVALENT"}:
        raise RuntimeError("Unexpected change")
    for replacement in (second, fresh, dict(first, status=400), dict(first, stderr_base64="")):
        other["results"][bound - 1][2] = replacement
        witness = compare(schedule, [side, other])
        if (witness["status"] != "NOT_EQUIVALENT" or witness["subscriber"]
                or witness["step"] != 2 or witness["sequence_index"] != bound - 1):
            raise RuntimeError(json.dumps(witness))
    print("Checked CSP finite trace completeness, fresh module state, clock, stderr framing and effect differences")


def check_stderr(cli, folder):
    roots = [folder / name / "source" for name in ("warn", "write")]
    original = 'console.warn(JSON.stringify({ event: "☃", ...record }));'
    direct = r'process.stderr.write(`${JSON.stringify({ event: "☃", ...record })}\n`);'
    template = """
export async function POST() {
    const record = { text: "%s 🚀\\n\\ud800" };
    LOG
    return new Response(null, { status: 204 });
}
"""
    ordinary = []
    grouped = []
    harness = (HERE / "csp.mjs.fixture").read_bytes()
    schedule = {"sequences": [["legacy"]], "requests": plan()["requests"], "subscriber": None}
    options = json.loads((HERE.parent / "emission.schema.json").read_bytes())["properties"]["compiler"]["const"]["options"]
    emitted_paths = []
    for i, root in enumerate(roots):
        root.mkdir(parents=True)
        path = root / ROUTE
        path.parent.mkdir(parents=True)
        path.write_text(template.replace("LOG", (original, direct)[i]))
        (root / "reverse.js").write_text(template.replace("LOG", (direct, original)[i]))
        config = root.parent / "config.json"
        config.write_text(json.dumps({"compilerOptions": options, "files": ["source/" + ROUTE]}))
        subprocess.run(["pnpm", "exec", "tsc", "-p", config], cwd=ROOT, check=True, timeout=60)
        path = root.parent / "out" / ROUTE
        emitted_paths.append(path)
        ordinary.append(execute(folder / f"plain-{i}", {ROUTE: path}, schedule, harness))
        grouped.append(execute(folder / f"grouped-{i}", {ROUTE: path}, dict(schedule, grouped=True), harness))
    if ordinary[0] != ordinary[1]:
        raise RuntimeError("Single string stderr writes disagree")
    grouped_witness(grouped, ordinary)
    reject(grouped_witness, ordinary, ordinary)
    reject(grouped_witness, grouped[::-1], ordinary)
    schema = validators()
    proof = folder / "stderr.lean"
    Draft202012Validator.check_schema(schema["stderr-proof"].schema)

    def run(action, status):
        proc = subprocess.run([cli, "prove-stderr", action, proof, *roots], capture_output=True, timeout=90)
        report = json.loads(proc.stdout)
        schema["stderr-proof"].validate(report)
        if (report["status"] != status or proc.returncode != (0 if status == "PROVEN_EQUIVALENT" else 2)
                or report["application_status"] != "UNSUPPORTED"):
            raise RuntimeError(report)
        return report

    proc = subprocess.run([cli, "emission", "--runtime", *roots], capture_output=True, timeout=60)
    runtime = json.loads(proc.stdout)
    schema["runtime"].validate(runtime)
    if proc.returncode != 2 or runtime["coverage"]["unresolved"] != 2:
        raise RuntimeError("An unchecked stderr substitution closed a module")
    emitted = run("--emit-lean", "PROVEN_EQUIVALENT")
    checked = run("--check-lean", "PROVEN_EQUIVALENT")
    if checked["binding"] != emitted["binding"] or checked["proof_artifact"]["theorems"] != 2:
        raise RuntimeError("Unstable stderr proof")
    edits = {c["runtime_path"]: c for c in runtime["changes"]}
    raw = proof.read_bytes()
    sites, _ = matched_site(runtime, edits, "stderr", emitted, raw, ROUTE)
    if [digest(p.read_bytes()) for p in emitted_paths] != edits[ROUTE]["emitted_sha256"]:
        raise RuntimeError("Different TypeScript output")
    for i, site in enumerate(sites):
        start, end = site["statement"]
        if emitted_paths[i].read_bytes()[start:end].decode() != (original, direct)[i]:
            raise RuntimeError("Stale stderr statement location")
    altered = deepcopy(emitted)
    altered["binding"]["stderr_checks"]["analysis"]["matches"][0]["sites"][1]["suffix"] = [13, 10]
    if schema["stderr-proof"].is_valid(altered):
        raise RuntimeError("Accepted another line ending")
    reject(matched_site, runtime, edits, "stderr", emitted, raw + b"extra", ROUTE)
    proof.write_bytes(raw.replace(b"rfl", b"sorry"))
    run("--check-lean", "INCONCLUSIVE")
    proof.write_bytes(raw)
    for root in roots:
        (root / "reverse.js").write_text("export const changed = true;")
    run("--check-lean", "INCONCLUSIVE")
    (roots[1] / ROUTE).write_text(template.replace("LOG", direct.replace("record", "different")))
    run("--check-lean", "UNSUPPORTED")
    print("Checked stderr proof in both directions, grouped Node output, tampering, stale evidence and changed payloads")


def check_counterfactuals(folder):
    request = plan()["requests"]["legacy"]
    harness = (HERE / "csp-witness.mjs.fixture").read_bytes()
    endpoints = [(0, 0), (1, 1)]
    matrix = {}
    for i, j in combinations(endpoints):
        log = "console.warn(line)" if not i else r'process.stderr.write(line + "\n")'
        handler = folder / f"handler-{i}-{j}.js"
        handler.write_text(f"""
import {{ normalize }} from "../../lib/client-identifier"
export async function POST(request) {{
    normalize(request.headers.get("x-forwarded-for"))
    const line = {json.dumps(LINE[:-1])}
    {log}
    return new Response(null, {{status: 204}})
}}
""")
        client = folder / f"client-{i}-{j}.js"
        flag = "u" if j else ""
        client.write_text(f'export function normalize(ip){{ return ip.replace(/%.*$/{flag}, "") }}')
        modules = {ROUTE: handler, CLIENT: client}
        versions = {ROUTE: i, CLIENT: j}
        matrix[i, j] = {host: observe(folder / f"post-{i}-{j}-{host}", modules, harness, request, host, versions)
                        for host in ("ordinary", *HOSTS.values())}
    for direction in (endpoints, endpoints[::-1]):
        if [item["path"] for item in attribute(direction, matrix)] != [ROUTE, CLIENT]:
            raise RuntimeError("Missing isolated difference")
    reject(attribute, endpoints, {pair: matrix[pair] for pair in endpoints})
    for host in ("ordinary", *HOSTS.values()):
        changed = deepcopy(matrix)
        changed[0, 1][host]["stderr"] += " "
        reject(attribute, endpoints, changed)
    names = sorted(approved())
    entry = {"path": ROUTE, "present": [True, True], "modules": len(names), "unresolved": [ROUTE], "changed": [ROUTE]}
    tree = {"entries": {ROUTE: {"roots": [ROUTE], "modules": names}}}
    report = {"origin": {"kind": "git", "root": "apps/web", "commit": "a" * 40, "candidate": "b" * 40},
              "semantic_model": "isolated-esm-runtime-v3", "changes": [{"runtime_path": ROUTE}],
              "routes": {"by_entry": [entry], "trees": [tree, tree]}}
    if select(report, lambda _: b"throw Error()") is not None:
        raise RuntimeError("Accepted unreviewed module")
    for other in (dict(report, assume_string_intrinsics=True), dict(report, changes=[]),
                  dict(report, routes=dict(report["routes"], trees=[tree, {"entries": {}}]))):
        if select(other, None) is not None:
            raise RuntimeError("Accepted different policy or route dependencies")
    print("Checked CSP host isolation, reversed changes, mixed modules, unknown sources and incomplete evidence")
