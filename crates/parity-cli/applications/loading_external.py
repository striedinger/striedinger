from copy import deepcopy
import hashlib
import json
import subprocess

from jsonschema import ValidationError

from pr_gate import verify_results


def corrupt(report, side):
    for key in ("receipt", "omitted", "extra", "missing", "duplicate", "reordered",
                "renamed", "target", "specifier", "span", "provider", "counts", "empty"):
        bad = deepcopy(report)
        receipt = bad["loading_replay"]
        row, = bad["changes"]
        witness = row["replay"]
        providers = witness["providers"]
        edge = witness["graphs"][side][0]["requests"][0]
        if key == "receipt":
            receipt["schema_version"] = "parity.loading-replay.v1"
        elif key == "omitted":
            del witness["providers"]
        elif key == "extra":
            providers["extra"] = []
        elif key == "missing":
            del providers["side"]
        elif key == "duplicate":
            edge["imports"].append(edge["imports"][0])
        elif key == "reordered":
            edge["imports"].reverse()
        elif key == "renamed":
            edge["imports"] = ["other"]
        elif key == "target":
            edge["target"] = "entry.mjs"
        elif key == "specifier":
            edge["specifier"] = "../escape"
        elif key == "span":
            edge["span"][1] -= 1
        elif key == "provider":
            providers["@test/p"].pop()
        elif key == "counts":
            receipt["synthetic_trials"] = 0
        else:
            providers["side"] = ["unused"]
        data = json.dumps(bad["changes"], sort_keys=True, separators=(",", ":")).encode()
        receipt["witnesses_sha256"] = hashlib.sha256(data).hexdigest()
        try:
            verify_results(bad, 1)
        except (ValueError, ValidationError):
            continue
        raise RuntimeError("Invalid synthetic provider evidence accepted for " + key)


def native(root, driver, observations, i):
    for specifier, body in {
        "@test/p": "export default 0;export const first=1,second=2,third=3;",
        "side": "export {};",
        "extra.mjs": "export const value=4;",
    }.items():
        package = root / "node_modules" / specifier
        package.mkdir(parents=True)
        (package/"package.json").write_text('{"type":"module","exports":"./index.mjs"}')
        (package/"index.mjs").write_text(body)
    for restricted in (False, True):
        output = subprocess.check_output(
            ["node", "--permission", f"--allow-fs-read={root}", "--input-type=module", "-"],
            input=driver.replace("RESTRICT", json.dumps(restricted)), cwd=root, text=True, timeout=10)
        if output.strip() != observations["restricted" if restricted else "control"][i]:
            raise RuntimeError("External controls disagree with Node package imports")


def check_external_loading(run, driver):
    deps = {"extra.mjs": r'export {third as renamed} from "@test/\u0070";'}
    common = 'import "side";import {value} from "extra.mjs";export {value};'
    before = 'import d from "@test/p";export {first as a} from "@test/p";' + common
    after = ('import {second as b,first} from "@test/p";import * as ns from "@test/p";'
             'import "./extra.mjs";export {b,first,ns};' + common)
    pair = [{**deps, "entry.mjs": source} for source in (before, after)]
    for side in (1, 0):
        report, roots = run(pair if side else pair[::-1], 1)
        row, = report["changes"]
        witness = row["replay"]
        if (row["method"] != "loading_replay" or witness["side"] != side
                or witness["denied"] != "./extra.mjs" or report["loading_replay"]["synthetic_trials"] != 1
                or witness["providers"] != {"@test/p": ["default", "first", "second", "third"],
                                            "extra.mjs": ["value"], "side": []}):
            raise RuntimeError("Expected one fixed host for both closures")
        corrupt(report, side)
        for i, root in enumerate(roots):
            native(root, driver, witness["observations"], i)

    controls = [
        ('import "new";', 'import "new";import "added";import "./extra.mjs";'),
        ('import "side";', 'import "side";import "./missing.mjs";'),
        ('import "side";', 'import "side";import {missing} from "./extra.mjs";export {missing};'),
        ('import "side";', 'import "side";import "./extra.mjs" with {type:"json"};'),
        ('import "side";', 'import "side";import "./extra.mjs";import "node:fs";'),
        ('export {a} from "./star.mjs";', 'export {a} from "./star.mjs";import "./extra.mjs";'),
    ]
    trees = [{**deps, "star.mjs": 'export * from "opaque";',
              **{f"test{j}.mjs": text[i] + "throw 1;" for j, text in enumerate(controls)}} for i in (0, 1)]
    report, _ = run(trees, 2)
    if report["coverage"]["different"] or report["coverage"]["unresolved"] != len(controls):
        raise RuntimeError("An incomplete synthetic host supplied a witness")

    mixed = [{"entry.mjs": body, "collision.mjs": 'import "./inner.mjs";' + body,
              "inner.mjs": "export function call({x" + ","*i + "}){return x}", **deps}
             for i, body in enumerate((before, after))]
    report, _ = run(mixed, 1)
    changes = {r["runtime_path"]: r for r in report["changes"]}
    inner = changes["inner.mjs"]
    graphs = changes["collision.mjs"]["replay"]["graphs"]
    hashes = [next(m["sha256"] for m in graph if m["path"] == "inner.mjs") for graph in graphs]
    if (inner["method"] != "binding_identity" or inner["emitted_sha256"] != hashes or hashes[0] == hashes[1]):
        raise RuntimeError("Link controls used a normalized dependency")

    overflow = [{**deps, **{f"m{k}.mjs": tree["entry.mjs"] for k in range(65)},
                 "local.mjs": ('import "./localdep.mjs";' if i else '') + 'throw 1;', "localdep.mjs": "export {};"}
                for i, tree in enumerate(pair)]
    report, _ = run(overflow, 2)
    if (report["loading_replay"]["synthetic_trials"] != 64 or report["coverage"]["different"] != 65
            or report["coverage"]["unresolved"] != 1):
        raise RuntimeError("Expected independent local and synthetic trial limits")
    print("Checked shared synthetic exports against Node packages, raw dependencies, failed links, budgets and tampering")
