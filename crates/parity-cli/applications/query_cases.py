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
QUERIES = ["Array.isArray(v) ? v[0] : v", 'typeof v === "string" ? v : v?.[0]']


def check_query_projections(cli, folder, validator, emission):
    roots = [folder / "query" / name / "source" for name in ("original", "candidate")]
    outputs = []
    for i, root in enumerate(roots):
        root.mkdir(parents=True)
        (root / "query.mts").write_text("export function first(v) { return " + QUERIES[i] + "; }")
        (root / "page.mts").write_text(PAGE.replace("/g,", "/gu,") if i else PAGE)
        (root / "format.mts").write_text('export function title(value) { return value ?? "missing"; }')
        config = root.parent / "tsconfig.json"
        config.write_text(json.dumps({"files": ["source/query.mts", "source/page.mts", "source/format.mts"],
                                      "compilerOptions": emission["properties"]["compiler"]["const"]["options"]}))
        subprocess.run(["pnpm", "exec", "tsc", "-p", config], check=True, timeout=60)
        outputs.append(root.parent / "out")

    def compare(paths):
        run = subprocess.run([cli, "emission", "--runtime", *paths], capture_output=True, timeout=90)
        report = json.loads(run.stdout)
        validator.validate(report)
        if run.returncode != 2 or report["status"] != "UNSUPPORTED" or report["coverage"]["unresolved"] != 2:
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
        for i, output in enumerate(outputs[::-1] if reverse else outputs):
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

    for path in (["restricted"], ["rule"], ["analysis", "providers", 0, "null_witness"],
                 ["analysis", "providers", 0, "consumers", 0, "sides", 0, "calls"]):
        altered = deepcopy(report["query_projections"])
        target = altered
        for key in path[:-1]:
            target = target[key]
        del target[path[-1]]
        if validator.is_valid(dict(report, query_projections=altered)):
            raise RuntimeError("Incomplete query evidence accepted")
    provider["null_witness"]["returns"].reverse()
    if validator.is_valid(report):
        raise RuntimeError("Inverted null witness accepted")
    (roots[1] / "page.mts").write_text(PAGE.replace('query["id"]', 'query["other"]'))
    if compare(roots)["query_projections"]["analysis"]["providers"][0]["consumers"]:
        raise RuntimeError("Changed key passed as a matching query consumer")
    print("Checked restricted query reads, direct null witness and consumer mutation on Node and Bun")
