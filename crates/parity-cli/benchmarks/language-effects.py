import hashlib
import json
from collections import Counter
from pathlib import Path
import runpy
from statistics import median
import sys
from tempfile import TemporaryDirectory


bench = runpy.run_path(str(Path(__file__).with_name("application-graph.py")))


def summarize(report):
    graph = report["graph"]
    search = report["language_search"]
    if search["failed_batches"] or search["truncated"]:
        raise ValueError("incomplete language search")
    examples = [report["counterexample"], *report["additional_counterexamples"]]
    by_path = {w["entry"]:w for w in examples}
    if len(by_path) != len(examples) or len(by_path) != report["coverage"]["different"]:
        raise ValueError("inconsistent witness count")
    counts = Counter()
    hits = Counter()
    for path, row in graph["patterns"].items():
        counts.update(row["kinds"])
        if path in by_path:
            hits.update(row["kinds"])
    if counts != search["patterns"]:
        raise ValueError("pattern count mismatch")
    blocked = search["initialization_blocked"]
    if len(blocked)!=len(set(blocked)) or any(graph["modules"][path]["rule"]!="unsupported" for path in blocked):
        raise ValueError("inconsistent initialization blockers")
    profiles = Counter()
    solver = search["path_search"]
    if solver["failed"] or solver["failed_replays"] or solver["vectors"] + solver["unsat"] > solver["queries"]:
        raise ValueError("incomplete path search")
    call_count = 0
    solved = 0
    confirmed = 0
    for path, witness in by_path.items():
        if graph["modules"][path]["rule"] != "counterexample":
            raise ValueError(path)
        if witness.get("kind") != "language_effect":
            continue
        confirmed += 1
        profile = witness["profile"]
        profiles[profile] += 1
        if profile in ("guided", "reads", "tuple", "receiver", "flow"):
            if len(witness["arguments"]) != witness["arity"]:
                raise ValueError("missing generated argument")
        elif witness["arguments"] is not None:
            raise ValueError("unexpected generated arguments")
        hint = witness["call_path"]
        if (profile == "flow") != (hint is not None):
            raise ValueError("unexpected call path")
        if hint is not None:
            call_count += 1
            spans = hint["calls"]
            lo, hi = spans[0]
            if not 1 <= len(spans) <= 6 or not any(
                files["local:"+path] == hint["module_sha256"] and start <= lo < hi <= end
                for files, (start, end) in zip(witness["graphs"], witness["declarations"], strict=True)
            ):
                raise ValueError("unbound call input")
        solved += witness["path_query_sha256"] is not None
        slot = witness["receiver_slot"]
        if (profile == "receiver") != (slot is not None) or slot is not None and not 0 <= slot < witness["arity"]:
            raise ValueError("invalid receiver")
        if (profile == "tuple") != bool(witness["tuple_bindings"]):
            raise ValueError("unknown tuple host")
        for specifier, name in witness["tuple_bindings"]:
            if name not in witness["externals"].get(specifier, []):
                raise ValueError("missing external tuple binding")
        if witness["original"] == witness["candidate"]:
            raise ValueError("identical event")
        if not any(all(witness[k] == t[k] for k in ("arity", "declarations")) and witness["export"] == t["name"]
                   for t in graph["patterns"][path]["exports"]):
            raise ValueError("unbound target")
        for tree, files, bases in zip(graph["trees"], witness["graphs"], witness["url_bases"], strict=True):
            if set(bases) != {k for k in files if tree[k.removeprefix("local:")].get("url_bases")}:
                raise ValueError("missing URL substitutions")
            for key, record in bases.items():
                base = "https://parity.invalid/" + hashlib.sha256(key.removeprefix("local:").encode()).hexdigest()
                if record["base"] != base or record["original"] != files[key] or record["sha256"] == files[key]:
                    raise ValueError("stale URL substitution")
            if "local:"+path not in files:
                raise ValueError("missing entry")
            for key, digest in files.items():
                if tree[key.removeprefix("local:")]["sha256"] != digest:
                    raise ValueError("stale module")
    calls = search["call_search"]
    if not call_count == calls["confirmed"] <= calls["pairs"] <= search["scheduled"] or not calls["pairs"] <= calls["vectors"] <= 6 * calls["pairs"]:
        raise ValueError("inconsistent call input counts")
    if confirmed != search["confirmed"] or solved != solver["confirmed"]:
        raise ValueError("unconfirmed count")
    return {"profiles":dict(profiles),"patterns":dict(counts),"with_witness":dict(hits),"rules":dict(Counter(
        module.get("reason",module["rule"]) for module in graph["modules"].values()))}


def positive_control(folder, graph):
    group = {path for path, item in graph["modules"].items() if item["rule"] == "discarded_returns"}
    before, after = graph["trees"]
    modules = {path for path in before if not path.startswith("scripts/")}
    paths = bench["dependencies"](before, modules)
    baseline = bench["sources"](paths)
    replacements = bench["sources"](group, bench["CANDIDATE"])
    if not group or set(baseline) != paths or any(baseline[k] != replacements[k] for k in group):
        raise ValueError("incomplete private-helper control")
    with TemporaryDirectory() as tmp:
        old, new = [Path(tmp) / name for name in ("base","replacement")]

        def versions(key, file):
            yield bench["BASE"], old / file, bytes
            yield bench["CANDIDATE" if key in group else "BASE"], new / file, bytes

        bench["materialize"](baseline, versions)
        result = bench["measure"](folder, "private-returns", "PROVEN_EQUIVALENT", "--bundler-urls", "--bundler-json", old, new)
    control = result["graph"]
    if set(control["modules"]) != modules:
        raise ValueError("unexpected control graph")
    for path in modules:
        item = control["modules"][path]
        if item != (graph["modules"][path] if path in group else {"rule":"identity"}):
            raise ValueError("unexpected decision for "+path)
        for i, tree in enumerate(control["trees"]):
            expected = after if i and path in group else before
            if tree[path]["sha256"] != expected[path]["sha256"]:
                raise ValueError("unexpected emitted bytes for "+path)
    print(len(group), "modules,", sum(len(control["modules"][p]["discard"]["helpers"]) for p in group), "private helpers")


def main():
    folder = Path(sys.argv[1])
    folder.mkdir()
    print("cli_sha256", hashlib.sha256(bench["CLI"].read_bytes()).hexdigest())
    baseline = None
    timings = []
    for i in range(3):
        report = bench["measure"](folder, f"history-{i}", "NOT_EQUIVALENT", "--bundler-urls", "--bundler-json",
                                  "--assume-promise-intrinsics", "--against", bench["BASE"], "--candidate", bench["CANDIDATE"], "--root", "apps/web")
        totals = summarize(report)
        stable = [report[k] for k in ("snapshot_sha256", "emitted_snapshot_sha256", "graph",
                                       "counterexample", "additional_counterexamples")]
        if baseline is None:
            baseline = stable
            print(json.dumps(totals, sort_keys=True))
        elif baseline != stable:
            raise ValueError("non-deterministic decisions")
        timings.append([report["duration_ms"], sum(report["compiler_ms"].values()), report["analysis_ms"],
                        report["rules"]["duration_ms"], report["language_search"]["duration_ms"]])
    print("median ms (total, compilers, graph, Lean, language search)", *[round(median(column),1) for column in zip(*timings)])
    positive_control(folder,report["graph"])


if __name__ == "__main__":
    main()
