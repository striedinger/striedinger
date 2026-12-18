import hashlib
from pathlib import Path
import runpy
import sys
from tempfile import TemporaryDirectory

bench = runpy.run_path(str(Path(__file__).with_name("application-graph.py")))
BASE = bench["BASE"]
CANDIDATE = bench["CANDIDATE"]
HELPER = "lib/consume-result.js"
FLAGS = ["--bundler-urls", "--bundler-json", "--assume-promise-intrinsics"]


def verify(group, report, expected):
    graph = report["graph"]
    if graph["modules"][HELPER]["owners"] != sorted(group):
        raise ValueError("helper escaped the group")
    plans = [graph["modules"][key] for key in group]
    if any(item["rule"] != "discarded_reactions" for item in plans):
        raise ValueError("unverified consumer")
    if sum(len(item["plan"]["registrations"]) for item in plans) != 13:
        raise ValueError("missing registration")
    for index, tree in enumerate(graph["trees"]):
        for key, module in tree.items():
            side = int(index == 1 and key in group | {HELPER})
            if module["sha256"] != expected[side][key]["sha256"]:
                raise ValueError(key)


def run(folder, trees, group, complete):
    entries = {k for k in trees[0] if not k.startswith("scripts/")} if complete else group
    paths = bench["dependencies"](trees[0], entries)
    mapping = bench["sources"](paths, BASE)
    changed = bench["sources"](group | {HELPER}, CANDIDATE)
    if mapping.keys() != paths or changed.keys() != group | {HELPER}:
        raise ValueError("missing source file")
    with TemporaryDirectory() as tmp:
        old, new = [Path(tmp) / side for side in ("before","after")]

        def versions(key, file):
            yield BASE, old / file, bytes
            if key not in group:
                yield BASE, new / file, bytes

        bench["materialize"](mapping, versions)
        bench["materialize"](changed, lambda key, file: [(CANDIDATE, new / file, bytes)])
        if not complete:
            bench["measure"](folder, "default", "UNSUPPORTED", *FLAGS[:-1], old, new)
        for i in range(3 if complete else 1):
            name = f"web-{i}" if complete else "closure"
            report = bench["measure"](folder, name, "PROVEN_EQUIVALENT", *FLAGS, old, new)
            verify(group, report, trees)
        if not complete:
            provider = "lib/copy-text.js"
            bench["materialize"]({provider:mapping[provider]}, lambda key,file: [(CANDIDATE,new/file,bytes)])
            rejected = bench["measure"](folder, "changed-producer", "NOT_EQUIVALENT", *FLAGS, old, new)
            if rejected["graph"]["modules"][provider]["rule"] != "counterexample":
                raise ValueError("missing provider witness")
            verify_clipboard(rejected, rejected["counterexample"])


def verify_clipboard(report, witness):
    sites = report["graph"]["consumption"]["sites"]
    links = [sites[i] for i in witness["registrations"]]
    if witness["export"] != "copyText" or len(links) != 4:
        raise ValueError("missing clipboard dependency")
    if any(any(o["producer"]["path"] != witness["entry"] for o in site["reactions"]["observations"]) for site in links):
        raise ValueError("wrong clipboard dependency")
    for case, mode in zip(witness["cases"], ["missing","rejected"], strict=True):
        prefix = ["write_text"] if mode == "rejected" else []
        if case["host"] != {"clipboard":mode} or case["original"] != {"events":prefix+["create","append","select","copy","remove"], "completion":"fulfilled_true"} or case["candidate"] != {"events":prefix, "completion":"fulfilled_false"}:
            raise ValueError("wrong clipboard trace")


def main():
    folder = Path(sys.argv[1])
    folder.mkdir()
    print("cli_sha256", hashlib.sha256(bench["CLI"].read_bytes()).hexdigest())
    report = bench["measure"](folder, "history", "NOT_EQUIVALENT", *FLAGS,
                              "--against", BASE, "--candidate", CANDIDATE, "--root", "apps/web")
    clipboard, = [w for w in report["additional_counterexamples"] if w["kind"] == "async_producer"]
    verify_clipboard(report, clipboard)
    graph = report["graph"]
    callers = {s["caller"] for s in graph["consumption"]["sites"] if s["helper"] == HELPER}
    group = {k for k in callers if graph["modules"][k].get("reason") == "unaccounted_consumer"}
    if len(group) != 12 or report["counterexample"]["export"] != "importMessageKey":
        raise ValueError("unexpected historical inventory")
    for complete in [False, True]:
        run(folder, graph["trees"], group, complete)


if __name__ == "__main__":
    main()
