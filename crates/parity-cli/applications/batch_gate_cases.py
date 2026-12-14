from copy import deepcopy
import json
from pathlib import Path
import tempfile

from batch_gate import apply, index, verify, verify_sources
from batch_types import diagnostics, infer, select
from browser_build import environment
from browser_cases import reject
from home_gate import SNAPSHOTS, digest


def check_evidence():
    before = {"a.ts": "old", "b.ts": "left"}
    after = {"a.ts": "new", "b.ts": "left"}
    row = {"paths": ["a.ts", "a.ts"], "source_sha256": ["old", "new"], "status": "PROVEN_EQUIVALENT",
           "runtime_path": "a.js", "method": "byte_identity", "emitted_sha256": ["same", "same"]}
    proof = {"changes": [row], "status": row["status"], "compiler": "test", "parity": "test",
             "semantic_model": "esm", "assumptions": [], "observable_equivalence": "test",
             "snapshot_sha256": [SNAPSHOTS[0], "new"], "routes": {"by_entry": []},
             "coverage": {"files": 2, "changed": 1, "unresolved": 0, "different": 0}}
    rows = index(proof, before, after)
    verify(proof, proof, rows, {"a.ts"}, before, after)
    reject(index, proof, before, dict(after, extra="untested"))
    reject(index, dict(proof, changes=[row, row]), before, after)
    reject(index, proof, before, {"a.ts": "stale", "b.ts": "left"})
    reject(verify, proof, proof, rows, set(), before, after)
    reject(verify, proof, proof, rows, {"a.ts", "b.ts"}, before, after)
    for key, value in (("compiler", "new"), ("assumptions", ["weaker"]), ("status", "TESTED_ONLY"),
                       ("snapshot_sha256", ["other", "new"]), ("observable_equivalence", "other")):
        reject(verify, proof, dict(proof, **{key: value}), rows, {"a.ts"}, before, after)
    for key, value in (("emitted_sha256", ["x", "x"]), ("method", "selector"), ("status", "UNSUPPORTED")):
        bad = deepcopy(proof)
        bad["changes"][0][key] = value
        reject(verify, proof, bad, rows, {"a.ts"}, before, after)
    with tempfile.TemporaryDirectory() as tmp:
        base = Path(tmp)
        reference = base / "reference"
        reference.mkdir()
        (reference / "x.ts").write_bytes(b"export const x=0;\n")
        patch = b"--- a/apps/web/x.ts\n+++ b/apps/web/x.ts\n@@ -1 +1 @@\n-export const x=0;\n+export const x=1;\n"
        expected = {"x.ts": digest(b"export const x=1;\n")}
        apply(reference, base / "correct", patch, expected)
        reject(apply, reference, base / "different", patch.replace(b"x=1", b"x=2"), expected)
        reject(verify_sources, reference, expected)


def check_batch():
    check_evidence()
    reject(diagnostics, 0, b"unexpected output")
    reject(diagnostics, 2, b"unknown failure")
    reject(diagnostics, 1, b"x.ts:1:3 - error TS1234: failed")
    errors, paths = diagnostics(2, b"x.ts:1:3 - error TS2322: failed\n  y.ts:1:2 - The expected type\n")
    if paths != {"x.ts", "y.ts"} or len(errors) != 1:
        raise RuntimeError("Lost a related location")
    edges = {"x.ts": {"a", "b", "c", "d", "e"}}
    if infer(errors, edges, lambda group: {} if "c" in group else errors) != {"c"}:
        raise RuntimeError("Wrong dependency trial")
    reject(infer, errors, {"x.ts": set()}, lambda group: {})
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        before, after, web = [root / name for name in ("before", "after", "web")]
        for folder in (before, after, web):
            folder.mkdir()
        config = {"compilerOptions": {"types": [], "strict": True, "target": "ESNext",
                                      "module": "ESNext", "moduleResolution": "bundler"}}
        (web / "tsconfig.json").write_text(json.dumps(config))
        (web / "consumer.ts").write_text('''import {value} from "./other";
async function load() {
  const {items} = await import("./provider");
  const mutable: number[] = items();
  mutable.push(value);
}
''')
        for folder in (before, after):
            ty = "readonly number[]" if folder == after else "number[]"
            (folder / "provider.ts").write_text(f"export function items(): {ty} {{ return []; }}")
            (folder / "other.ts").write_text("export const value" + (": number" if folder == after else "") + " = 1;")
        selected, deferred, runs = select(web, before, after, {"provider.ts", "other.ts"}, environment(tmp), root)
        if (selected != {"other.ts"} or set(deferred) != {"provider.ts"}
                or deferred["provider.ts"]["reason"] != "dependency_trial"
                or runs[deferred["provider.ts"]["retry"]]["exit"] != 2
                or runs[-1]["exit"] or runs[-1]["trial_restorations"]
                or (web / "provider.ts").read_bytes() != (before / "provider.ts").read_bytes()
                or (web / "other.ts").read_bytes() != (after / "other.ts").read_bytes()):
            raise RuntimeError("Failed mixed type recovery through a dynamic import")
    print("Checked web batch selection, dependency trials, policy drift and patch replay")
