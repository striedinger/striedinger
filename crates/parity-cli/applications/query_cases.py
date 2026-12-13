from copy import deepcopy
import hashlib
import json
from pathlib import Path
import subprocess


PAGE = """import { first as read } from "./query.mjs";
import { title } from "./format.mjs";
export function page(query) {
    const label = read(query["name"])?.trim().replaceAll(/\\s+/g, " ");
    const index = Number(read(query["id"]));
    return [title(label), Number.isFinite(index) ? index : -1];
}"""
LOADER = """import { jsx } from "react/jsx-runtime";
import { page as state } from "./page.mjs";
import { Card } from "./card.mjs";
import { fetchName } from "./service.mjs";
export async function load({query: params, select}) {
    const [name, index] = state(await params);
    const result = await fetchName(name, select).catch(() => "offline");
    return jsx(Card, { result, index });
}"""
ENTRY = """import { Suspense as Wait } from "react";
import { jsx, jsxs } from "react/jsx-runtime";
import { Card } from "./card.mjs";
import { load as nested } from "./loader.mjs";
export default async function Route({ query: incoming }) {
    const label = await Promise.resolve("heading");
    return jsxs(Card, { children: [jsx(Card, { label }), jsx(Wait, {
        fallback: null, children: jsx(nested, { query: incoming, "#eval": label })
    })] });
}"""
SERVICE = """export async function fetchName(name, select) {
    return select(name)?.replace(/X$/, select("replacement"));
}"""
QUERIES = ["Array.isArray(v) ? v[0] : v", 'typeof v === "string" ? v : v?.[0]']


def check_query_projections(cli, folder, validator, emission, proof_validator):
    peer = "require('node:module').createRequire(require.resolve('@testing-library/react')).resolve('react/package.json')"
    react = Path(subprocess.check_output(["node", "-p", peer], text=True, timeout=15).strip()).parent
    roots = [folder / "query" / name / "source" for name in ("original", "candidate")]
    outputs = []
    for i, root in enumerate(roots):
        root.mkdir(parents=True)
        (root / "query.mts").write_text("export function first(v) { return " + QUERIES[i] + "; }")
        (root / "page.mts").write_text(PAGE.replace("/g,", "/gu,") if i else PAGE)
        (root / "format.mts").write_text('export function title(value) { return value ?? "missing"; }')
        (root / "loader.mts").write_text(LOADER)
        (root / "card.mts").write_text("export function Card() {}")
        (root / "service.mts").write_text(SERVICE.replace("/,", "/u,") if i else SERVICE)
        (root / "entry.mts").write_text(ENTRY)
        config = root.parent / "tsconfig.json"
        config.write_text(json.dumps({"files": sorted("source/" + p.name for p in root.glob("*.mts")),
                                      "compilerOptions": emission["properties"]["compiler"]["const"]["options"]}))
        subprocess.run(["pnpm", "exec", "tsc", "-p", config], check=True, timeout=60)
        outputs.append(root.parent / "out")
        runtime = outputs[-1] / "node_modules/react"
        runtime.parent.mkdir(parents=True)
        runtime.symlink_to(react, target_is_directory=True)

    def compare(paths, unresolved=3):
        run = subprocess.run([cli, "emission", "--runtime", *paths], capture_output=True, timeout=90)
        report = json.loads(run.stdout)
        validator.validate(report)
        if run.returncode != 2 or report["status"] != "UNSUPPORTED" or report["coverage"]["unresolved"] != unresolved:
            raise RuntimeError("A domain-restricted claim escaped to the file comparison")
        return report

    for reverse in (False, True):
        report = compare(roots[::-1] if reverse else roots)
        section = report["query_projections"]
        provider, = section["analysis"]["providers"]
        consumer, = provider["consumers"]
        proof = Path(__file__).parents[2] / "parity-core/proofs/SearchParam.lean"
        if (provider["array_side"] != int(reverse) or section["rule"]["sha256"] != hashlib.sha256(proof.read_bytes()).hexdigest()
                or len(consumer["regexp_sites"]) != 1 or consumer["path"] != "page.mjs"):
            raise RuntimeError(section)
        link, = report["query_pages"]["analysis"]["matches"]
        if link["suspense_path"] != [1] or link["loader"] != "loader.mjs":
            raise RuntimeError(link)
        section = report["query_loaders"]
        loader, = section["analysis"]["matches"]
        proof = proof.with_name("QueryLoader.lean")
        if (loader["query_prop"] != "query" or loader["client"] != consumer["path"] or loader["props"] != ["index", "result"]
                or section["rule"]["sha256"] != hashlib.sha256(proof.read_bytes()).hexdigest()):
            raise RuntimeError(section)
        for i, output in enumerate(outputs[::-1] if reverse else outputs):
            text = (output / "loader.mjs").read_bytes()
            service = (output / "service.mjs").read_bytes()
            dep = loader["dependencies"][1]
            site, = dep["regexp_sites"]
            if (hashlib.sha256(text).hexdigest() != loader["emitted_sha256"]
                    or text[slice(*loader["client_call"])] != b"state(await params)"
                    or hashlib.sha256(service).hexdigest() != dep["emitted_sha256"][i]
                    or service[slice(*site["literals"][i])] != (b"/X$/u" if i != int(reverse) else b"/X$/")):
                raise RuntimeError(loader)
            query = (output / "query.mjs").read_bytes()
            page = (output / "page.mjs").read_bytes()
            client = consumer["sides"][i]
            expected = [b'read(query["name"])', b'read(query["id"])']
            if (hashlib.sha256(page).hexdigest() != consumer["emitted_sha256"][i]
                    or hashlib.sha256(query).hexdigest() != provider["emitted_sha256"][i]
                    or [page[slice(*v["span"])] for v in client["calls"]] != expected
                    or [v["key"] for v in client["calls"]] != ["name", "id"]
                    or client["dependencies"] != {"format.mjs": hashlib.sha256((output / "format.mjs").read_bytes()).hexdigest()}):
                raise RuntimeError(client)
            if not reverse:
                driver = output / "driver.mjs"
                driver.write_bytes(Path(__file__).with_name("query.js.fixture").read_bytes())
                for engine in ("node", "bun"):
                    subprocess.run([engine, driver, provider["null_witness"]["returns"][i]], check=True, timeout=20)

    check_page_proofs(cli, folder, roots, proof_validator)
    for path in (["restricted"], ["rule"], ["analysis", "providers", 0, "null_witness"],
                 ["analysis", "providers", 0, "consumers", 0, "sides", 0, "calls"]):
        altered = deepcopy(report["query_projections"])
        target = altered
        for key in path[:-1]:
            target = target[key]
        del target[path[-1]]
        if validator.is_valid(dict(report, query_projections=altered)):
            raise RuntimeError("Incomplete query evidence accepted")
    for field in ("rule", "assumptions", "client_call", "dependencies"):
        altered = deepcopy(report)
        target = altered["query_loaders"]
        if field not in target:
            target = target["analysis"]["matches"][0]
        del target[field]
        if validator.is_valid(altered):
            raise RuntimeError("Incomplete loader evidence accepted")
    detached = dict(report)
    del detached["query_projections"]
    if validator.is_valid(detached):
        raise RuntimeError("Detached query loader accepted")
    provider["null_witness"]["returns"].reverse()
    if validator.is_valid(report):
        raise RuntimeError("Inverted null witness accepted")
    (roots[1] / "service.mts").write_text(SERVICE.replace("X$", "Y$"))
    if "query_loaders" in compare(roots):
        raise RuntimeError("Changed service inherited a query proof")
    (roots[1] / "service.mts").write_text(SERVICE.replace("/,", "/u,"))
    (roots[1] / "loader.mts").write_text(LOADER.replace("result, index", "result, index: 0"))
    if "query_loaders" in compare(roots, 4):
        raise RuntimeError("Changed JSX props inherited a query proof")
    (roots[1] / "loader.mts").write_text(LOADER)
    (roots[1] / "page.mts").write_text(PAGE.replace('query["id"]', 'query["other"]'))
    if compare(roots)["query_projections"]["analysis"]["providers"][0]["consumers"]:
        raise RuntimeError("Changed key passed as a matching query consumer")
    print("Checked restricted query reads, loader settlement, direct null witness and mutations on Node and Bun")

def check_page_proofs(cli, folder, roots, validator):
    proof = folder / "pages.lean"

    def run(option, expected):
        proc = subprocess.run([cli, "prove-pages", option, proof, *roots], capture_output=True, timeout=90)
        report = json.loads(proc.stdout)
        validator.validate(report)
        if proc.returncode != (0 if expected == "PROVEN_EQUIVALENT" else 2) or report["status"] != expected:
            raise RuntimeError(report.get("diagnostic", expected))
        return report

    emitted = run("--emit-lean", "PROVEN_EQUIVALENT")
    checked = run("--check-lean", "PROVEN_EQUIVALENT")
    data = proof.read_bytes()
    binding = checked["binding"]
    digest = hashlib.sha256(json.dumps(binding, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode()).hexdigest()
    if (emitted["binding"] != binding or digest != checked["binding_sha256"] or checked["application_status"] != "UNSUPPORTED"
            or checked["proof_artifact"]["sha256"] != hashlib.sha256(data).hexdigest() or b"#eval" in data):
        raise RuntimeError("Page proof lost its scope or binding")
    for key in ("parameter", "suspense_path", "tree", "loader_binding"):
        invalid = deepcopy(checked)
        del invalid["binding"]["query_pages"]["analysis"]["matches"][0][key]
        if validator.is_valid(invalid):
            raise RuntimeError("Accepted a partial page proof")
    run("--emit-lean", "INCONCLUSIVE")
    if proof.read_bytes() != data:
        raise RuntimeError("Overwrote an existing proof")
    proof.write_bytes(data.replace(b"verify page0 rfl", b"by sorry"))
    run("--check-lean", "INCONCLUSIVE")
    proof.write_bytes(data)
    other = roots[1] / "extra.mts"
    other.write_text("export const unrelated = 1;")
    run("--check-lean", "INCONCLUSIVE")
    other.unlink()
    entry = roots[1] / "entry.mts"
    entry.write_text(ENTRY.replace("query: incoming,", "query: Promise.resolve({}),"))
    run("--check-lean", "UNSUPPORTED")
    entry.write_text(ENTRY)
    print("Checked original promise identity through Suspense, Lean binding, tampering and stale query page proofs")
