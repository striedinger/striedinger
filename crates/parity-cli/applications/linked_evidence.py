import hashlib
import re

from loading_evidence import verify_graph


RUNTIME = {"react", "react/jsx-runtime"}


def verify_providers(side, graph, extra, bindings):
    pending = set(extra) - RUNTIME
    reached = set()
    while pending:
        name = pending.pop()
        if name in reached:
            continue
        reached.add(name)
        record = graph["providers"].get(name)
        if not record or bindings.setdefault((side, name), record) != record:
            raise ValueError("Unresolved or inconsistent render dependency")
        if name == "cnfast":
            if record["id"] != name:
                raise ValueError("Wrong runtime dependency")
            continue
        match = re.fullmatch(r"(@workspace/[a-zA-Z0-9][a-zA-Z0-9_-]{0,63})(?:/[a-zA-Z0-9._/-]+)?", name)
        if (not match or any(p.lower() in ("", ".", "..", "node_modules") for p in name.split("/"))
                or "manifest_sha256" not in record):
            raise ValueError("Invalid workspace request")
        package = match[1]
        source = record["source"]
        stem, dot, ext = source.rpartition(".")
        if (not stem or not dot or ext not in {"ts", "tsx", "mts", "js", "jsx", "mjs"}
                or source.endswith((".d.ts", ".d.mts"))
                or any(p.lower() in ("", ".", "..", "node_modules") for p in source.split("/"))):
            raise ValueError("Invalid workspace target")
        suffix = ".mjs" if ext in ("mts", "mjs") else ".js"
        if (record["id"] != package + "/" + stem + suffix
                or bindings.setdefault((side, package, "manifest"), record["manifest_sha256"]) != record["manifest_sha256"]
                or bindings.setdefault((side, record["id"], "module"), record) != record):
            raise ValueError("Conflicting workspace target")
        if record["requests"] != sorted(set(record["requests"])):
            raise ValueError("Noncanonical provider requests")
        pending.update(set(record["requests"]) - RUNTIME)
    if reached != set(graph["providers"]):
        raise ValueError("Unreachable workspace provider")


def verify_entries(plan):
    size = plan["bytes"]
    end_stack = []
    bodies = []
    previous = -1
    parameters = 0
    for entry in plan["entries"]:
        lo, hi = entry["body"]
        sites = [item["offset"] for item in entry["sites"]]
        if not entry["asynchronous"] and any(item["kind"] in ("await", "for_await") for item in entry["sites"]):
            raise ValueError("Suspension outside an async body")
        while end_stack and end_stack[-1] <= lo:
            previous = end_stack.pop()
        for i, parameter in enumerate(entry["parameter_sites"]):
            if (not previous < parameter["offset"] < lo
                    or (parameter["kind"] == "rest" and i + 1 != len(entry["parameter_sites"]))):
                raise ValueError("Invalid parameter site or misplaced rest binding")
            previous = parameter["offset"]
            parameters += 1
        if (not previous < lo < hi <= size or (end_stack and hi > end_stack[-1])
                or sites != sorted(set(sites)) or not lo <= sites[0] <= sites[-1] < hi
                or (not entry["expression"] and sites[0] == lo)):
            raise ValueError("Invalid guarded body")
        end_stack.append(hi)
        bodies.append((lo, hi))
        previous = lo
    for entry in plan["entries"]:
        lo, hi = entry["body"]
        if any(lo < other < hi and any(other <= item["offset"] < limit for item in entry["sites"])
               for other, limit in bodies):
            raise ValueError("Wrong enclosing body")
    return parameters


def verify_entry_guards(graph, plans):
    guards = graph.get("entry_guards", {})
    if not guards.keys() <= {m["path"] for m in graph["modules"]}:
        raise ValueError("Unlinked guarded body")
    parameters = 0
    for module in graph["modules"]:
        plan = guards.get(module["path"])
        digest = module["sha256"]
        if plans.setdefault(("entry", digest), plan) != plan:
            raise ValueError("Inconsistent body guards for one emitted module")
        if plan is not None:
            if plan["sha256"] != digest or plan["audited_sha256"] == digest:
                raise ValueError("Unbound body guard")
            parameters += verify_entries(plan)
    return len(guards), parameters


def verify_linked_graphs(report, rows, method, sources, providers=None):
    receipt = report.get(method)
    if not receipt:
        return
    policy = receipt["linker"]
    total = policy["attempted"]
    batches = policy["batches"]
    if (report["origin"]["kind"] != "git" or "candidate" not in report["origin"]
            or policy["failed_batches"] > batches or not batches <= total <= batches * policy["batch_pairs"]
            or len(rows) > min(total, (batches - policy["failed_batches"]) * policy["batch_pairs"])):
        raise ValueError("Invalid linked inventory")
    changes = {row["runtime_path"]: row for row in report["changes"]}
    bindings = providers if providers is not None else {}
    count = 0
    parameters = 0
    for row in rows:
        direct = []
        for side, graph in enumerate(row["replay"]["graphs"]):
            requests = {}
            modules = graph["modules"]
            direct.append(verify_graph(row, modules, side, changes, sources, requests))
            if method in ("linked_exec_replay", "linked_callback_replay"):
                if requests or graph["providers"]:
                    raise ValueError("Unexpected nonlocal provider")
                continue
            if len(modules) == 1 and set(requests) <= RUNTIME:
                raise ValueError("Empty linked context")
            verify_providers(side, graph, requests, bindings)
            guarded, sites = verify_entry_guards(graph, bindings)
            count += guarded
            parameters += sites
        replay = row["replay"]
        if any(g.get("entry_guards") for g in replay["graphs"]):
            expected = [hashlib.sha256(text.encode()).hexdigest() for text in replay["html"]]
            if replay.get("entry_html_sha256") != expected:
                raise ValueError("Entry-only renders differ from the ordinary observations")
        elif "entry_html_sha256" in replay:
            raise ValueError("Unexpected entry-only renders")
        if direct[0] != direct[1]:
            raise ValueError("Incompatible linked roots")
    if policy.get("guarded_modules", 0) != count:
        raise ValueError("Incorrect entry guard count")
    if policy.get("parameter_sites", 0) != parameters:
        raise ValueError("Incorrect parameter site count")
