from copy import deepcopy

from jsonschema import ValidationError

from loading_evidence import digest
from pr_gate import verify_results


def rehash_trial(report):
    receipt = report.get("loading_replay")
    if receipt:
        batch, = receipt["batches"]
        batch["witnesses_sha256"] = receipt["witnesses_sha256"] = digest(report["changes"])
        receipt["batches_sha256"] = digest(receipt["batches"])


def check_batch_evidence(report):
    for key in ("cut", "duplicate", "order", "index", "failed", "missing", "hash", "worker",
                "bytes", "synthetic", "swapped", "downgrade"):
        bad = deepcopy(report)
        receipt = bad["loading_replay"]
        batches = receipt["batches"]
        a, b = batches
        if key == "cut":
            batches.pop()
        elif key == "duplicate":
            batches.append(b)
        elif key == "order":
            batches.reverse()
        elif key == "index":
            b["indices"] = [len(bad["changes"])]
        elif key == "failed":
            b.update(status="TIMEOUT", diagnostic="worker timed out")
            del b["confirmed"], b["witnesses_sha256"]
        elif key == "missing":
            a["confirmed"].pop()
        elif key == "hash":
            a["witnesses_sha256"] = b["witnesses_sha256"]
        elif key == "worker":
            a["input_sha256"] = "0" * 64
        elif key == "bytes":
            a["input_bytes"] = 2097153
        elif key == "synthetic":
            a["synthetic_trials"] += 1
        elif key == "swapped":
            a["indices"], b["indices"] = b["indices"], a["indices"]
        else:
            receipt["schema_version"] = "parity.loading-replay.v2"
        if key != "worker":
            receipt["batches_sha256"] = digest(batches)
        try:
            verify_results(bad, 1)
        except (ValueError, ValidationError):
            continue
        raise RuntimeError("Accepted altered loading batch " + key)


def check_batches(run, deps, pair):
    overflow = [{**deps, **{f"file{i:03}.mjs": tree["entry.mjs"] for i in range(257)}} for tree in pair]
    report, _ = run(overflow, 2)
    receipt = report["loading_replay"]
    if (report["coverage"]["different"] != 256 or report["coverage"]["unresolved"] != 1
            or [len(b["confirmed"]) for b in receipt["batches"]] != [64] * 4
            or report["changes"][-1]["status"] != "UNSUPPORTED"):
        raise RuntimeError("Expected exactly four batches and a pending final edit")

    modules = {f"dep{i:02}.mjs": f'export const data="{i}' + "x" * 50000 + '";' for i in range(44)}
    for first in (0, 22):
        modules[f"chunk{first}.mjs"] = "".join(f'import "./dep{i:02}.mjs";' for i in range(first, first + 22))
    modules["both.mjs"] = 'import "./chunk0.mjs";import "./chunk22.mjs";'
    files = [{**modules, **{f"subject{i}.mjs": (f'import "./{key}.mjs";' if side else "") + "throw 1;"
                             for i, key in enumerate(("chunk0", "both", "chunk22"))}} for side in (0, 1)]
    report, _ = run(files, 2)
    batches = report["loading_replay"]["batches"]
    if ([b["confirmed"] for b in batches] != [[0], [2]] or report["coverage"]["unresolved"] != 1
            or any(not 1000000 < b["input_bytes"] <= 2097152 for b in batches)):
        raise RuntimeError("A large trial was truncated or blocked its neighbors")
    print("Checked byte rollover, indivisible oversized graphs and the four-worker limit")
