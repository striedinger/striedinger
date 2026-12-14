from copy import deepcopy
import hashlib
import json
import subprocess

from jsonschema import ValidationError

from pr_gate import verify_results


PAIRS = [
    ("/(?<name>a)?()(.)/", "/(?<name>a)?()(.)/u"),
    ("/(a)?/", "/(a?)/"),
    ("/(?<left>a)/", "/(?<right>a)/"),
    ("/a/", "/(a)/"),
    ("/^.$/", "/^.$/u"),
    ("/.+?/", "/.+?/u"),
    ("/a/", "/b/"),
    (r"/\ud800$/", "/b/"),
    (r"/\udc00/", "/b/"),
    ("/(?<__proto__>a)?/", "/(?<__proto__>a?)/"),
    ("/(a)/g", "/(b)/g"),
    ("/(.)/y", "/(.)/uy"),
]
DRIVER = """
const units = text => Array.from({length:text.length}, (_,i)=>text.charCodeAt(i));
const capture = value => value === undefined ? {kind:"undefined"} : {kind:"string",units:units(value)};
function call(pair, input) {
    const value = pair(String.fromCharCode(...input));
    if (value === null) return {kind:"null"};
    return {kind:"match", input:units(value.input), index:value.index, values:Array.from(value, capture),
        groups:Object.entries(value.groups ?? {}).map(([name,x])=>({name,value:capture(x)}))};
}
"""


def sources(name, patterns):
    return {f"{name}{i:02}.mjs": f"const re = {pattern}; export function read(text) {{ return re.exec(text); }}"
            for i, pattern in enumerate(patterns)}


def check_captures(cli, folder):
    counter = iter(range(10))

    def run(trees, code, *flags):
        i = next(counter)
        roots = []
        for j, files in enumerate(trees):
            root = folder / "captures" / str(i) / str(j)
            root.mkdir(parents=True)
            roots.append(root)
            for path, text in files.items():
                (root / path).write_text(text)
        proc = subprocess.run([cli, "emission", "--runtime", *flags, *roots], capture_output=True, timeout=40)
        report = json.loads(proc.stdout)
        verify_results(report, proc.returncode)
        if proc.returncode != code:
            raise RuntimeError(report)
        return report

    trees = [sources("positive", side) for side in zip(*PAIRS, strict=True)]
    for flags in ([], ["--assume-regexp-intrinsics"]):
        report = run(trees, 1, *flags)
        if (report["evidence_kind"] != "runtime_capture_replay"
                or report["capture_replay"]["confirmed_exports"] != len(PAIRS)
                or "dispatch_replay" in report):
            raise RuntimeError(report)
    dual = [{"both.mjs": "export function check(x){return /^.$/FLAG.test(x)} export function get(x){return /^.$/FLAG.exec(x)}".replace("FLAG", flag)}
            for flag in ("", "u")]
    combined = run(dual, 1, "--assume-regexp-intrinsics")
    if (combined["string_probes"]["different_exports"] != 1
            or combined["changes"][0]["method"] != "capture_replay"):
        raise RuntimeError(combined)
    reverse = run(trees[::-1], 1)
    for row, other in zip(report["changes"], reverse["changes"], strict=True):
        w, v = row["replay"], other["replay"]
        if (w["sites"] != v["sites"][::-1] or w["input"] != v["input"]
                or w["original"] != v["candidate"] or w["candidate"] != v["original"]):
            raise RuntimeError((w, v))
    for side, files in enumerate(trees):
        driver = DRIVER + "\nconst results = [];\n"
        for row in report["changes"]:
            text = files[row["runtime_path"]].replace("export ", "")
            driver += "{" + text + " results.push(call(read," + json.dumps(row["replay"]["input"]) + "))}\n"
        for engine in ("node", "bun"):
            raw = subprocess.check_output([engine, "--input-type=module", "-e",
                                           driver + "console.log(JSON.stringify(results))"], timeout=10)
            if json.loads(raw) != [r["replay"][("original", "candidate")[side]] for r in report["changes"]]:
                raise RuntimeError((engine, side))

    first = report["changes"][0]["replay"]
    if (first["input"] != [55296, 56320] or first["original"]["values"][0]["units"] != [55296]
            or first["candidate"]["values"][0]["units"] != [55296, 56320]
            or first["original"]["values"][1] != {"kind": "undefined"}
            or first["original"]["values"][2] != {"kind": "string", "units": []}):
        raise RuntimeError(first)
    for edit in ("input", "offset", "missing", "same", "worker", "export", "span", "group", "hole", "tag"):
        bad = deepcopy(report)
        witness = bad["changes"][0]["replay"]
        receipt = bad["capture_replay"]
        if edit == "input":
            witness["input"][0] = 0
        elif edit == "offset":
            witness["original"]["index"] = 1
        elif edit == "missing":
            del bad["capture_replay"]
        elif edit == "same":
            witness["original"] = witness["candidate"]
        elif edit == "worker":
            receipt["worker_sha256"] = "0" * 64
        elif edit == "export":
            witness["export"] = "other"
        elif edit == "span":
            witness["sites"][0]["pattern"][0] += 1
        elif edit == "group":
            witness["original"]["groups"][0]["value"] = {"kind": "string", "units": [1]}
        elif edit == "hole":
            witness["original"]["values"][1] = None
        else:
            witness["original"]["values"][1]["kind"] = "string"
        if edit != "export":
            raw = json.dumps(bad["changes"], sort_keys=True, separators=(",", ":")).encode()
            receipt["witnesses_sha256"] = hashlib.sha256(raw).hexdigest()
        try:
            verify_results(bad, 1)
        except (ValueError, ValidationError):
            continue
        raise RuntimeError(edit)

    skipped = [sources("opaque", ["/(a)/", "/(a)/d", "/" + "()" * 17 + "/"]),
               sources("opaque", ["/([a])/", "/(b)/d", "/" + "(a?)" * 17 + "/"])]
    blocked = run(skipped, 2)
    if (blocked["coverage"]["unresolved"] != 3 or blocked["capture_replay"]["status"] != "INCONCLUSIVE"):
        raise RuntimeError(blocked)
    mixed = run([{**a, **b} for a, b in zip(trees, skipped, strict=True)], 2)
    if mixed["coverage"]["different"] != len(PAIRS) or mixed["coverage"]["unresolved"] != 3:
        raise RuntimeError(mixed)
    print("Checked direct RegExp returns in both directions, UTF-16 captures, optional and named groups and ten evidence mutations")
