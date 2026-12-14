import argparse
import json
from pathlib import Path
import shutil
import subprocess
import tempfile
from time import monotonic

from jsonschema import Draft202012Validator

from browser_rotation import DIRECTORY, PATH, PINS, PROVIDER, production, repair, schedule
from home_gate import CANDIDATE, HERE, ORIGINAL, ROOT, SNAPSHOTS, digest, git
from home_verdict import store, validators
from web_gate import baseline


CLI = ROOT / "target/release/parity"
MODULE = PROVIDER[:-3] + ".js"
CALLER = DIRECTORY + "text-schemes.js"
ENTRY = "app/[locale]/tools/[slug]/page.js"
PROOF = ROOT / "crates/parity-core/proofs/AsciiLetters.lean"


def run_cli(output, name, args, code, validator):
    proc = subprocess.run([CLI, *args], cwd=ROOT, capture_output=True, timeout=300)
    (output / (name + ".json")).write_bytes(proc.stdout)
    result = json.loads(proc.stdout)
    validator.validate(result)
    if proc.returncode != code:
        raise ValueError(("Unexpected CLI exit", name, proc.returncode))
    return result


def link(report):
    rows = {c["runtime_path"]: c for c in report["changes"]}
    provider, caller = rows[MODULE], rows[CALLER]
    route, = (r for r in report["routes"]["by_entry"] if r["path"] == ENTRY)
    if (report["status"] != "UNSUPPORTED" or report["snapshot_sha256"] != SNAPSHOTS
            or provider["source_sha256"] != PINS or provider["status"] != "NOT_EQUIVALENT"
            or provider["method"] != "string_replay" or MODULE not in route["different"] or route["present"] != [True, True]):
        raise ValueError("Unpinned comparison or missing route obligation")
    for name in (CALLER, DIRECTORY + "text-encoder.js", DIRECTORY + "codec-result.js"):
        if rows[name]["method"] != "byte_identity" or len(set(rows[name]["emitted_sha256"])) != 1:
            raise ValueError("Changed caller, result or React component")
    probes, consumers = report["string_probes"], report["string_consumers"]
    file, = (r for r in consumers["files"] if r["runtime_path"] == CALLER)
    use, = (u for u in file["uses"] if u["pair"]["provider"] == MODULE)
    group = probes["files"][use["file"]]
    entry = group["entries"][use["entry"]]
    context = {"owner": "runTextCodec", "operand": "text",
               "operation": {"kind": "switch_argument", "case": "rot13",
                             "request": "./codec-result", "wrapper": "succeed"}}
    if (probes["truncated"] or consumers["truncated"] or probes["status"] != "NOT_EQUIVALENT"
            or provider["replay"]["file"] != use["file"] or use["entry"] not in provider["replay"]["entries"]
            or group["runtime_path"] != MODULE or group["emitted_sha256"] != provider["emitted_sha256"]
            or file["comparison_sha256"] != caller["emitted_sha256"] or use["pair"]["context"] != context
            or entry["status"] != "NOT_EQUIVALENT" or entry["name"] != use["pair"]["export"]
            or entry["name"] != "rot13"):
        raise ValueError("Unlinked rotation result")
    witness, = entry["counterexamples"]
    value, = witness["inputs"]
    word = value["payload"]
    expected = {"ſ": "n", "K": "i"}[word]
    if (value != {"kind": "string", "payload": word} or witness["original"] != value
            or witness["candidate"] != {"kind": "string", "payload": expected}
            or use["observations"] != [{"scenario": "argument", "values": [word, expected], "different": True}]):
        raise ValueError("Mismatched switch argument")
    return witness


def verify_repair(output, validator):
    proof = run_cli(output, "letters", ["verify-proof", PROOF], 0,
                    Draft202012Validator(json.loads((HERE.parent / "result.schema.json").read_bytes())))
    artifact, = proof["proof_artifacts"]
    if (proof["status"] != "PROVEN_EQUIVALENT" or proof["semantic_model"] != "ascii-letters-v1"
            or artifact["sha256"] != digest(PROOF.read_bytes())):
        raise ValueError("Unbound letter scan proof")
    with tempfile.TemporaryDirectory() as tmp:
        old, fixed = [Path(tmp) / name for name in ("reference", "repair")]
        baseline(old)
        raw = (old / PROVIDER).read_bytes()
        original = git("cat-file", "blob", ORIGINAL + ":apps/web/" + PROVIDER)
        if list(map(digest, (original, raw))) != PINS:
            raise ValueError("Unexpected provider pair")
        fixed_source = repair(raw)
        (old / PROVIDER).write_bytes(original)
        shutil.copytree(old, fixed)
        (fixed / PROVIDER).write_bytes(fixed_source)
        (output / "repaired.ts").write_bytes(fixed_source)
        result = run_cli(output, "isolated", ["emission", "--runtime", "--routes",
                         "--assume-string-intrinsics", old, fixed], 0, validator)
    row, = result["changes"]
    sites = row["regexp_sites"]
    rule = {"model": proof["semantic_model"], "theorem": artifact["theorem"],
            "sha256": artifact["sha256"], "checked_during_emission": False}
    if (result["status"] != "PROVEN_EQUIVALENT" or not result["assume_string_intrinsics"]
            or result["coverage"]["files"] != 2676 or result["coverage"]["unresolved"]
            or row["runtime_path"] != MODULE or row["method"] != "regexp_equivalence"
            or row["source_sha256"] != [PINS[0], digest(fixed_source)]
            or row["canonical_sha256"] != row["emitted_sha256"][0]
            or len(sites) != 2 or any(s["method"] != "replaceAll" or s["unicode_side"] != 1 for s in sites)
            or sites[0]["ascii_letters"] != rule):
        raise ValueError("Missing conditional module proof")
    return {"status": result["status"], "scope": "Candidate tree with only the historical provider restored versus the isolated ASCII repair.",
            "assumptions": result["assumptions"], "snapshots": result["snapshot_sha256"],
            "coverage": result["coverage"], "source_sha256": row["source_sha256"],
            "duration_ms": result["duration_ms"], "abstract_proof": artifact,
            "proof_checking_ms": proof["proof_checking_ms"]}


def compare(samples, witness, repaired):
    left, right, fixed = [trace for _, trace in samples]
    infos = [info for info, _ in samples]
    if ([i["revision"] for i in infos] != [ORIGINAL, CANDIDATE, CANDIDATE]
            or [i["provider_sha256"] for i in infos] != [*PINS, repaired]
            or infos[1]["source_listing_sha256"] != infos[2]["source_listing_sha256"]
            or not left["chromium"] or any(t["chromium"] != left["chromium"] or t["path"] != PATH
                                           for _, t in samples)):
        raise ValueError("Mismatched production builds")
    word = witness["inputs"][0]["payload"]
    actions = schedule(word)
    regressions = {"ſ": ("n", "a"), "K": ("i", "v"), "aKſz😀": ("ninm😀", "avaz😀")}
    for index, (_, trace) in enumerate(samples):
        if len(trace["steps"]) != 2 * len(actions):
            raise ValueError("Incomplete schedule")
        for i, (mode, text) in enumerate(actions):
            first, second = trace["steps"][2*i:2*i+2]
            rotated = {"Parity 123": "Cnevgl 123", "aKſz😀": "nKſm😀"}.get(text, text)
            expected = (rotated, text)
            if mode == "rot47":
                expected = ("2KſK😀", text)
            elif index == 1:
                expected = regressions.get(text, expected)
            if (first["action"] != "fill" or first["input"] != text or second["action"] != "Swap"
                    or (first["output"], second["output"]) != expected or second["input"] != first["output"]
                    or first["scheme"] != mode or second["scheme"] != mode):
                raise ValueError("Unexpected rotation history")
    differences = [i for i, (a, b) in enumerate(zip(left["steps"], right["steps"], strict=True))
                   if a["output"] != b["output"]]
    if (differences != [0, 1, 2, 3, 6, 7] or left["steps"] != fixed["steps"]
            or left["steps"][0]["output"] != witness["original"]["payload"]
            or right["steps"][0]["output"] != witness["candidate"]["payload"]):
        raise ValueError("Missing linked browser witness or failed repair control")
    return {"status": "NOT_EQUIVALENT", "chromium": left["chromium"], "path": PATH,
            "changed_output_steps": differences, "steps_per_build": len(left["steps"]),
            "before": left["steps"][:2], "after": right["steps"][:2], "repair": "TESTED_ONLY"}


def run(output):
    start = monotonic()
    output.mkdir(parents=True)
    validator = validators()["runtime"]
    report = run_cli(output, "history", ["emission", "--runtime", "--routes", "--against", ORIGINAL,
                     "--root", "apps/web"], 2, validator)
    witness = link(report)
    isolated = verify_repair(output, validator)
    versions, samples = production(output, witness["inputs"][0]["payload"])
    browser = compare(samples, witness, isolated["source_sha256"][1])
    result = {"schema_version": "parity.browser-rotation.v1", "status": browser["status"],
              "scope": "Historical English text encoder production outputs for scheduled ROT13 and ROT47 actions.",
              "historical": {"snapshots": SNAPSHOTS, "coverage": report["coverage"],
                             "duration_ms": report["duration_ms"], "export_witness": witness},
              "isolated_repair": isolated, "browser": browser, "versions": versions,
              "duration_s": monotonic() - start,
              "files_sha256": {p.relative_to(output).as_posix(): digest(p.read_bytes())
                               for p in sorted(output.rglob("*")) if p.is_file()}}
    store(output / "verdict.json", result)
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 1


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Reproduce the historical text encoder regression and check an isolated repair.")
    parser.add_argument("--output", required=True, type=Path)
    try:
        code = run(parser.parse_args().output.resolve())
    except Exception as error:
        print(json.dumps({"status": "INCONCLUSIVE", "diagnostic": str(error)[:512]}))
        code = 2
    raise SystemExit(code)
