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
        if direct[0] != direct[1]:
            raise ValueError("Incompatible linked roots")
