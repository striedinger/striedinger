from copy import deepcopy
import hashlib
import json
from pathlib import Path
import subprocess

from jsonschema import ValidationError
from pr_gate import verify_results

here = Path(__file__).resolve().parent
core = here.parents[1] / "parity-core"


def example(candidate):
    page = "for (let n=1;n<=doc.numPages;n++)"
    index = "for (let n=0;n<doc.numPages;n++)"
    item = "for (const n of items)"
    prelude = ""
    if candidate:
        prelude = 'import {processBatch as batch,range as seq} from "./helper.mjs";'
        page = "for await (const n of batch(seq(1,doc.numPages+1)))"
        index = "for await (const n of batch(seq(0,doc.numPages)))"
        item = "for await (const n of batch(items))"
    return prelude + """
export async function boxes(doc, signal) {
    const pages = [];
    PAGE {
        signal.throwIfAborted();
        const page = await doc.getPage(n);
        pages.push(page);
    }
    return pages;
}
export async function text(signal, onPage, doc) {
    PAGE {
        signal.throwIfAborted();
        onPage(n);
        await doc.getPage(n);
    }
}
export async function redact(doc, pattern) {
    INDEX {
        const page = await doc.getPage(n + 1);
        await page.match(pattern);
    }
}
export async function zip(items, render, onProgress) {
    const entries = [];
    ITEM {
        const {blob, name} = await render(n);
        entries.push({data:blob,name});
        onProgress?.(entries.length);
    }
    return entries;
}
""".replace("PAGE", page).replace("INDEX", index).replace("ITEM", item)


def check_batches(cli, folder, validator, emission):
    roots = [folder / "batch" / name / "source" for name in ["original", "candidate"]]
    provider = (core / "src/frontend/continuations/batch.js.fixture").read_bytes()
    for side, path in enumerate(roots):
        path.mkdir(parents=True)
        (path / "entry.mts").write_text(example(side))
        (path / "helper.mts").write_bytes(provider)
        config = path.parent / "config.json"
        config.write_text(json.dumps({"files": ["source/entry.mts", "source/helper.mts"],
                                      "compilerOptions": emission["properties"]["compiler"]["const"]["options"]}))
        subprocess.run(["pnpm", "exec", "tsc", "--project", config], check=True, timeout=60)
    proc = subprocess.run([cli, "emission", "--runtime", *roots], capture_output=True, timeout=60)
    report = json.loads(proc.stdout)
    validator.validate(report)
    evidence = report["batch_checks"]
    if (proc.returncode != 1 or report["status"] != "NOT_EQUIVALENT" or evidence["status"] != "NOT_EQUIVALENT"
            or evidence["skipped"] or evidence["truncated"] or len(evidence["entries"]) != 4):
        raise RuntimeError(report)
    verify_results(report, proc.returncode)
    receipt = report["async_iteration_replay"]
    row, = report["changes"]
    if (receipt["confirmed_exports"] != 4 or row["method"] != "async_iteration_replay"
            or report["coverage"]["unresolved"] or report["coverage"]["different"] != 1):
        raise RuntimeError(receipt)
    for key in ("control", "provider", "entry", "receipts", "clock", "export", "package"):
        changed = deepcopy(report)
        replay = changed["changes"][0]["replay"]
        graphs = replay["graphs"]
        if key == "control":
            graphs[2] = graphs[1]
        elif key == "provider":
            graphs[1][0]["sha256"] = "0" * 64
        elif key == "entry":
            replay["cases"].pop()
        elif key == "clock":
            replay["cases"][0]["traces"][1].pop()
        elif key == "export":
            replay["cases"][0]["export"] = "unrelated"
        elif key == "package":
            graphs[1].insert(0, {"id": "fflate", "sha256": "0" * 64, "path": None, "segmenters": 0})
        else:
            changed["async_iteration_replay"]["worker_sha256"] = "0" * 64
        data = json.dumps(changed["changes"], ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode()
        changed["async_iteration_replay"]["witnesses_sha256"] = hashlib.sha256(data).hexdigest()
        try:
            verify_results(changed, proc.returncode)
        except (ValueError, ValidationError):
            continue
        raise RuntimeError(f"Accepted inconsistent async replay {key}")
    if (evidence["provider_sha256"] != hashlib.sha256(provider).hexdigest()
            or evidence["abstract_rule"]["sha256"] != hashlib.sha256((core / "proofs/BatchEntry.lean").read_bytes()).hexdigest()):
        raise RuntimeError(evidence)
    for side, path in enumerate(roots):
        out = path.parent / "out"
        data = (out / "entry.mjs").read_bytes()
        if (out / "helper.mjs").read_bytes() != provider:
            raise RuntimeError("Pinned provider emission changed")
        expected = {}
        for entry in evidence["entries"]:
            site = entry["site"]
            prefix = site["prefixes"][side]
            if (entry["emitted_sha256"][side] != hashlib.sha256(data).hexdigest()
                    or site["provider"] != "helper.mjs"
                    or not data[slice(*prefix["declaration"])].startswith(f"async function {site['export']}(".encode())
                    or data[slice(*prefix["operation"])] not in (b"onPage(n)", b"doc.getPage(n)", b"doc.getPage(n + 1)", b"render(n)")
                    or data[slice(*prefix["loop_header"])].startswith(b"for await") != bool(side)):
                raise RuntimeError(site)
            expected[site["export"]] = entry["counterexample"][path.parent.name]
        script = (here / "batch.js.fixture").read_text()
        for cmd in (["node", "--permission", f"--allow-fs-read={out}", "--input-type=module", "-"], ["bun", "-"]):
            actual = json.loads(subprocess.check_output(cmd, input=script, cwd=out, text=True, timeout=10))
            if actual != expected:
                raise RuntimeError((actual, expected))
    for key in ["abstract_rule", "interpreter_sha256", "provider_sha256"]:
        changed = deepcopy(report)
        if key == "abstract_rule":
            changed["batch_checks"][key]["sha256"] = "0" * 64
        else:
            changed["batch_checks"][key] = "0" * 64
        if validator.is_valid(changed):
            raise RuntimeError(f"Accepted altered {key}")
    for key in ["counterexample", "site", "emitted_sha256"]:
        changed = deepcopy(report)
        del changed["batch_checks"]["entries"][0][key]
        if validator.is_valid(changed):
            raise RuntimeError(f"Accepted missing {key}")
    evidence["entries"][0]["counterexample"]["candidate"].clear()
    if validator.is_valid(report):
        raise RuntimeError("Accepted incomplete cancellation evidence")
    for dependency, common in (("export function unused() { return 1 }", ""),
                               ("export const missing = sideEffect()", 'import "./helper.mjs";'),
                               ("export const missing = sideEffect()", "")):
        for side, path in enumerate(roots):
            (path / "entry.mts").write_text('import {missing} from "./dep.mjs";' + common + example(side))
            (path / "dep.mts").write_text(dependency)
        proc = subprocess.run([cli, "emission", "--runtime", *roots], capture_output=True, timeout=60)
        blocked = json.loads(proc.stdout)
        verify_results(blocked, proc.returncode)
        if not common and "sideEffect" in dependency:
            if (proc.returncode != 1 or blocked["evidence_kind"] != "runtime_loading_replay"
                    or "async_iteration_replay" in blocked
                    or blocked["changes"][0]["replay"]["denied"] != "./helper.mjs"):
                raise RuntimeError("Only static loading may distinguish this graph")
            continue
        if (proc.returncode != 2 or blocked["status"] != "UNSUPPORTED"
                or blocked["batch_checks"]["status"] != "NOT_EQUIVALENT"
                or blocked["coverage"]["different"] or blocked["coverage"]["unresolved"] != 1):
            raise RuntimeError(blocked)
    print("Checked batch entry order, real AbortSignal cancellation and rejection identities on Node and Bun")
