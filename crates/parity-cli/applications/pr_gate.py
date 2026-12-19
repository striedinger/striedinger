import argparse
import hashlib
import json
from pathlib import Path
import re
import subprocess
from time import perf_counter

from jsonschema import Draft202012Validator, ValidationError
from referencing import Registry, Resource

from csp_witness import confirm
from linked_evidence import verify_linked_graphs
from loading_evidence import verify_loading
from promise_witness import confirm_promises


HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
WEB = "apps/web"
SUCCESS = {"PROVEN_EQUIVALENT", "SOLVER_VERIFIED"}


def validators():
    schemas = {name: json.loads((HERE.parent / f"{name}.schema.json").read_bytes())
               for name in ("changes", "emission", "runtime")}
    registry = Registry().with_resources((s["$id"], Resource.from_contents(s)) for s in schemas.values())
    return {name: Draft202012Validator(s, registry=registry) for name, s in schemas.items()}


def git(repo, *args, env=None):
    return subprocess.run(["git", "--no-replace-objects", *args], cwd=repo, check=True,
                          env=env, capture_output=True, timeout=60).stdout


def inventory(repo, base, candidate):
    for commit in (base, candidate):
        if (not re.fullmatch(r"[0-9a-f]{40}(?:[0-9a-f]{24})?", commit)
                or git(repo, "rev-parse", "--verify", commit + "^{commit}").decode().strip() != commit):
            raise ValueError("Full commit IDs required")
    raw = git(repo, "diff-tree", "--no-commit-id", "-r", "-z", "--raw", "--no-renames",
              "--no-abbrev", "--no-ext-diff", "--no-textconv", "--ignore-submodules=none", base, candidate, "--")
    if not raw:
        return set(), ["empty diff"]
    fields = raw.decode().split("\0")
    if fields.pop() or len(fields) % 2:
        raise ValueError("Malformed Git diff")
    paths = set()
    blocked = []
    for header, path in zip(fields[::2], fields[1::2], strict=True):
        before, after, old, new, kind = header.split()
        if (not path.startswith(WEB + "/") or before not in (":100644", ":100755")
                or before[1:] != after or old == new or kind != "M"):
            blocked.append(path)
        else:
            paths.add(path.removeprefix(WEB + "/"))
    return paths, blocked


def worker_digest():
    directory = HERE.parent / "src/app/emission"
    source = (directory / "replay.mts").read_bytes()
    link = b'import { context, hash, linkedBatch, renderer, renderPair } from "./realm.mjs";'
    if source.count(link) != 1:
        raise ValueError("Unbound replay worker")
    return hashlib.sha256(source.replace(link, (directory / "realm.mts").read_bytes())).hexdigest()


def verify_descriptors(report):
    receipt = report.get("descriptor_replay", {})
    rows = [row for row in report["changes"] if row["method"] == "descriptor_replay"]
    if receipt.get("status") != "NOT_EQUIVALENT":
        if rows:
            raise ValueError("Missing descriptor evidence")
        return
    matches = report["script_checks"]["analysis"]["matches"]
    if (len(rows) != receipt["confirmed_exports"] or len(rows) != len(matches)
            or receipt["worker_sha256"] != worker_digest()):
        raise ValueError("Different descriptor worker or counts")
    for index, (row, pair) in enumerate(zip(rows, matches, strict=True)):
        before, after = pair["sites"]
        if (row["runtime_path"] != pair["path"] or row["emitted_sha256"] != pair["emitted_sha256"]
                or any(before[k] != after[k] for k in ("export", "prop"))
                or before["channel"] == after["channel"]
                or row["replay"] != {"match": index, "export": before["export"], "inputs": [{before["prop"]: {}}],
                                     "original": before["channel"], "candidate": after["channel"]}):
            raise ValueError("Unbound descriptor witness")


def verify_namespaces(report):
    receipt = report.get("namespace_replay", {})
    rows = [row for row in report["changes"] if row["method"] == "namespace_replay"]
    if receipt.get("status") != "NOT_EQUIVALENT":
        if rows:
            raise ValueError("Missing namespace evidence")
        return
    encoded = json.dumps(rows, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode()
    if (len(rows) != receipt["confirmed_modules"]
            or receipt["worker_sha256"] != worker_digest()
            or receipt["witnesses_sha256"] != hashlib.sha256(encoded).hexdigest()):
        raise ValueError("Changed namespace evidence")
    changes = {r["runtime_path"]: r for r in report["changes"]}
    seen = {}
    selectors = {s["paths"][0]: s for s in report["selector_evidence"]["changes"]}
    for row in rows:
        key = row["runtime_path"]
        item = selectors.get(key)
        if (not item or item["paths"] != [key, key] or item["sha256"] != row["emitted_sha256"]
                or item["status"] != "UNSUPPORTED"):
            raise ValueError("Namespace replay for another module")
        witness = row["replay"]
        if (witness["original"] == witness["candidate"]
                or any(witness[side] != sorted(set(witness[side])) for side in ("original", "candidate"))):
            raise ValueError("Expected different ordered namespace keys")
        for side in witness["dependencies"]:
            verify_dependencies(row, side, changes, seen)


def verify_dependencies(row, side, changes, seen):
    if len({item["id"] for item in side}) != len(side) or len({item["path"] for item in side}) != len(side):
        raise ValueError("Duplicate module binding")
    for item in side:
        path, sha = item["path"], item["sha256"]
        if (path not in (item["id"], item["id"] + ".js") or path == row["runtime_path"]
                or seen.setdefault(path, sha) != sha
                or (path in changes and changes[path]["emitted_sha256"] != [sha, sha])):
            raise ValueError("Inconsistent dependency binding")


def witnessed_rows(report, method, version):
    receipt = report.get(method, {})
    rows = [row for row in report["changes"] if row["method"] == method]
    if receipt.get("status") != "NOT_EQUIVALENT":
        if rows:
            raise ValueError("Missing replay evidence")
        return []
    encoded = json.dumps(rows, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode()
    count = sum(len(row["replay"]["cases"]) for row in rows) if method == "async_iteration_replay" else len(rows)
    if (receipt["schema_version"] != version or count != receipt["confirmed_exports"]
            or receipt["worker_sha256"] != worker_digest()
            or receipt["witnesses_sha256"] != hashlib.sha256(encoded).hexdigest()):
        raise ValueError("Changed replay evidence")
    return rows


def verify_captures(report):
    for row in witnessed_rows(report, "capture_replay", "parity.capture-replay.v1"):
        witness = row["replay"]
        units = witness["input"]
        if (witness["original"] == witness["candidate"]
                or row["emitted_sha256"][0] == row["emitted_sha256"][1]):
            raise ValueError("No capture difference")
        for site in witness["sites"]:
            start, end = site["pattern"]
            if (site["call"][0] >= site["call"][1] or len(set(site["flags"])) != len(site["flags"])
                    or end - start != 2 + len(site["text"].encode()) + len(site["flags"])):
                raise ValueError("Invalid capture site")
        for result in (witness["original"], witness["candidate"]):
            if result["kind"] == "null":
                continue
            index = result["index"]
            full = result["values"][0]["units"]
            groups = result["groups"]
            if (result["input"] != units or index > len(units) or units[index:index+len(full)] != full
                    or len({item["name"] for item in groups}) != len(groups)
                    or any(item["value"] not in result["values"][1:] for item in groups)):
                raise ValueError("Inconsistent match projection")
            for value in result["values"][1:]:
                if value["kind"] == "string":
                    part = value["units"]
                    if not any(units[i:i+len(part)] == part for i in range(len(units)+1)):
                        raise ValueError("Capture is not a substring of the input")


def verify_dispatch(report):
    rows = witnessed_rows(report, "dispatch_replay", "parity.dispatch-replay.v2")
    for row in rows:
        left, right = row["replay"]["sites"]
        if (left["unicode"] == right["unicode"] or row["emitted_sha256"][0] == row["emitted_sha256"][1]
                or any(site[key][0] >= site[key][1] for site in (left, right) for key in ("call", "pattern"))):
            raise ValueError("Invalid receiver witness")


def verify_callback_names(report, sources):
    method = "linked_callback_replay"
    rows = witnessed_rows(report, method, "parity.linked-callback-replay.v1")
    verify_linked_graphs(report, rows, method, sources)
    if not rows:
        return
    selectors = {s["paths"][0]: s for s in report["selector_evidence"]["changes"]}
    for row in rows:
        path = row["runtime_path"]
        item = selectors.get(path)
        witness = row["replay"]
        callback = witness["callback"]
        labels = callback["names"]
        if (not item or item["paths"] != [path, path] or item["sha256"] != row["emitted_sha256"]
                or item["status"] != "UNSUPPORTED" or row["emitted_sha256"][0] == row["emitted_sha256"][1]
                or (not witness["arity"] and witness["installation"] == "own")
                or any(lo >= hi for lo, hi in witness["declarations"] + callback["arguments"])
                or labels[0] == labels[1] or witness["runs"] != [labels, labels[::-1]] * 2):
            raise ValueError("Invalid callback descriptor observation")


def verify_regexp_observations(report, sources):
    rows = witnessed_rows(report, "regexp_exec_replay", "parity.regexp-exec-replay.v1")
    rows += witnessed_rows(report, "regexp_get_replay", "parity.regexp-get-replay.v1")
    linked = witnessed_rows(report, "linked_exec_replay", "parity.linked-exec-replay.v3")
    verify_linked_graphs(report, linked, "linked_exec_replay", sources)
    rows.extend(linked)
    if not rows:
        return
    changes = {r["runtime_path"]: r for r in report["changes"]}
    selectors = {s["paths"][0]: s for s in report["selector_evidence"]["changes"]}
    seen = {}
    for row in rows:
        path = row["runtime_path"]
        item = selectors.get(path)
        witness = row["replay"]
        if (not item or item["paths"] != [path, path] or item["sha256"] != row["emitted_sha256"]
                or item["status"] != "UNSUPPORTED" or row["emitted_sha256"][0] == row["emitted_sha256"][1]):
            raise ValueError("Invalid RegExp observation subject")
        if row["method"] == "linked_exec_replay":
            bits = witness["escaped_unicode"]
            prior = "".join("1" if v else "0" for v in witness["forwarded_unicode"])
            traces = [prior + ("1" if bit else "0") for bit in bits]
            verify_exec_input(witness)
            if (any(a >= b for a, b in witness["declarations"])
                    or bits[0] == bits[1] or witness["runs"] != [traces, traces[::-1]] * 2):
                raise ValueError("Invalid linked exec observation")
            continue
        operation = "operation" if row["method"] == "regexp_get_replay" else "call"
        if (witness["escaped_unicode"] != [s["unicode"] for s in witness["sites"]]
                or any(s[k][0] >= s[k][1] for s in witness["sites"] for k in (operation, "pattern"))):
            raise ValueError("RegExp prediction and escaped tokens disagree")
        verify_dependencies(row, witness["dependencies"], changes, seen)


def ordinary_key(key):
    blocked = {"constructor", "prototype", "toString", "valueOf", "toLocaleString",
               "isPrototypeOf", "hasOwnProperty", "propertyIsEnumerable"}
    return (not key.startswith("__") and key not in blocked
            and re.fullmatch(r"[a-zA-Z_$][a-zA-Z_$0-9]{0,63}", key))


def verify_exec_input(witness):
    inputs = witness["inputs"]
    if "record_input" not in witness:
        if len(set(inputs)) > 1:
            raise ValueError("Inconsistent argument strings")
        return
    record = witness["record_input"]
    key = record["key"]
    encoded = json.dumps(inputs, sort_keys=True, separators=(",", ":")).encode()
    if (not ordinary_key(key) or inputs != [{key: "a"}] or not any(record["sites"])
            or hashlib.sha256(encoded).hexdigest() != record["inputs_sha256"]):
        raise ValueError("Invalid exec argument")
    for (start, end), site in zip(witness["declarations"], record["sites"], strict=True):
        if site is None:
            continue
        if "via" in site:
            link = site["via"]
            lo, hi = link["call"]
            left, right = link["declaration"]
            if not start <= lo < hi <= end or not (right <= start or end <= left):
                raise ValueError("Invalid exec argument forwarding")
            start, end = left, right
        lo, hi = site["property"]
        if not start <= lo < hi <= end or hi - lo not in (len(key), len(key) + 2):
            raise ValueError("Invalid exec property location")


def verify_component_input(witness):
    keys = set()
    for (start, end), fields in zip(witness["declarations"], witness["bindings"], strict=True):
        for key, (lo, hi) in fields.items():
            if key in {"key", "ref"} or not ordinary_key(key) or not start <= lo < hi <= end:
                raise ValueError("Invalid component binding")
            keys.add(key)
    shape = witness["shape"]
    props = witness["props"]
    encoded = json.dumps(props, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode()
    if (set(props) != keys or (shape == "empty") != (not keys)
            or hashlib.sha256(encoded).hexdigest() != witness["props_sha256"]):
        raise ValueError("Unbound component props")


def verify_static_renders(report, sources):
    linked = witnessed_rows(report, "linked_render_replay", "parity.linked-render-replay.v5")
    providers = {}
    verify_linked_graphs(report, linked, "linked_render_replay", sources, providers)
    components = witnessed_rows(report, "component_render_replay", "parity.component-render-replay.v5")
    verify_linked_graphs(report, components, "component_render_replay", sources, providers)
    for row in components:
        verify_component_input(row["replay"])
    linked.extend(components)
    rows = witnessed_rows(report, "static_render_replay", "parity.static-render-replay.v1")
    rows.extend(linked)
    if not rows:
        return
    selectors = {s["paths"][0]: s for s in report["selector_evidence"]["changes"]}
    for row in rows:
        path = row["runtime_path"]
        subject = selectors.get(path)
        if (not subject or subject["paths"] != [path, path] or subject["sha256"] != row["emitted_sha256"]
                or subject["status"] != "UNSUPPORTED" or row["emitted_sha256"][0] == row["emitted_sha256"][1]):
            raise ValueError("Invalid static render subject")
        witness = row["replay"]
        a, b = (html.encode() for html in witness["html"])
        limit = 8192
        if row["method"] != "static_render_replay":
            limit = 32768
            hashes = [hashlib.sha256(data).hexdigest() for data in (a, b)]
            pair = json.dumps(witness["html"], ensure_ascii=False, separators=(",", ":")).encode()
            if hashes != witness["html_sha256"] or len(pair) > 131072:
                raise ValueError("Invalid linked HTML bytes")
        index = witness["first_different_byte"]
        if (type(index) is not int or any(start >= end for start, end in witness["declarations"])
                or max(len(a), len(b)) > limit or b"\x00" in a or b"\x00" in b
                or a[:index] != b[:index] or a[index:index+1] == b[index:index+1]):
            raise ValueError("Invalid static HTML witness")


def verify_iterations(report):
    rows = witnessed_rows(report, "async_iteration_replay", "parity.async-iteration-replay.v1")
    if not rows:
        return
    batch = report["batch_checks"]
    if report["async_iteration_replay"]["node"] != batch["node"]:
        raise ValueError("Different scheduling oracle")
    selectors = {s["paths"][0]: s for s in report["selector_evidence"]["changes"]}
    changes = {row["runtime_path"]: row for row in report["changes"]}
    seen = {}
    for row in rows:
        path = row["runtime_path"]
        hashes = row["emitted_sha256"]
        item = selectors.get(path)
        if (not item or item["paths"] != [path, path] or item["sha256"] != hashes
                or item["status"] != "UNSUPPORTED" or hashes[0] == hashes[1]):
            raise ValueError("Invalid async iteration subject")
        graphs = row["replay"]["graphs"]
        if graphs[0][-1] != graphs[2][-1]:
            raise ValueError("Different control root")
        for i, graph in enumerate(graphs):
            root = graph[-1]
            if (root["path"] != path or root["id"] != path or root["sha256"] != hashes[int(i == 1)]
                    or len(set(m["id"] for m in graph)) != len(graph)
                    or len(set(m["path"] for m in graph)) != len(graph)
                    or sum(m["segmenters"] for m in graph) > 8):
                raise ValueError("Inconsistent iteration graph")
            for module in graph[:-1]:
                binding, key, sha = module["id"], module["path"], module["sha256"]
                if key is None:
                    if (binding != "fflate" or module["segmenters"]
                            or sha != "b7ca4450b19559a1d50eb381adcee94b82449674be4cd17789d9beba7e6122a1"):
                        raise ValueError("Unpinned package")
                    continue
                side = int(i != 0)
                if (key not in (binding, binding + ".js")
                        or seen.setdefault((side, key), sha) != sha
                        or (key in changes and changes[key]["emitted_sha256"][side] != sha)):
                    raise ValueError("Inconsistent iteration dependency")
        cases = row["replay"]["cases"]
        indices = [j for j, e in enumerate(batch["entries"]) if e["runtime_path"] == path]
        if [c["entry"] for c in cases] != indices or len(set(c["export"] for c in cases)) != len(cases):
            raise ValueError("Incomplete async iteration replay")
        for case in cases:
            entry = batch["entries"][case["entry"]]
            site = entry["site"]
            predicted = entry["counterexample"]
            if (entry["emitted_sha256"] != hashes or case["export"] != site["export"]
                    or case["input"] != site["input"]
                    or not any(m["path"] == site["provider"] and m["sha256"] == batch["provider_sha256"]
                               for m in graphs[1][:-1])
                    or case["traces"] != [[predicted[k]] * 2 for k in ("original", "candidate", "original")]):
                raise ValueError("Iteration replay and prediction disagree")


def verify_replays(report):
    verify_loading(report)
    verify_iterations(report)
    linked_sources = {}
    verify_callback_names(report, linked_sources)
    verify_regexp_observations(report, linked_sources)
    verify_static_renders(report, linked_sources)
    verify_captures(report)
    verify_dispatch(report)
    verify_namespaces(report)
    verify_descriptors(report)
    receipt = report.get("string_replay", {})
    rows = [row for row in report["changes"] if row["method"] == "string_replay"]
    if receipt.get("status") != "NOT_EQUIVALENT":
        if rows:
            raise ValueError("Missing replay evidence")
        return
    probes = report["string_probes"]
    interpreter = HERE.parent / "src/app/emission/probes.js.fixture"
    encoded = json.dumps(probes["files"], ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode()
    if (receipt["schema_version"] != "parity.string-replay.v2"
            or receipt["witnesses_sha256"] != hashlib.sha256(encoded).hexdigest()
            or receipt["node"] != probes["node"] or receipt["confirmed_exports"] != probes["different_exports"]
            or receipt["worker_sha256"] != worker_digest()
            or probes["interpreter_sha256"] != hashlib.sha256(interpreter.read_bytes()).hexdigest()):
        raise ValueError("Different string replay tools or counts")
    expected = {}
    count = 0
    for i, group in enumerate(probes["files"]):
        indices = []
        for j, entry in enumerate(group["entries"]):
            if entry["status"] != "NOT_EQUIVALENT":
                continue
            witness, = entry["counterexamples"]
            if witness["original"] == witness["candidate"]:
                raise ValueError("Equal observations")
            indices.append(j)
        if indices:
            expected[i] = indices
            count += len(indices)
    for row in rows:
        link = row["replay"]
        index = link["file"]
        if expected.pop(index, None) != link["entries"]:
            raise ValueError("Missing or reused export")
        group = probes["files"][index]
        if any(row[key] != group[key] for key in ("runtime_path", "emitted_sha256")):
            raise ValueError("Replay for another module")
    if expected or count != receipt["confirmed_exports"]:
        raise ValueError("Incomplete export coverage")


def verify_closed_bindings(report):
    rows = [row for row in report["changes"] if row["method"] == "closed_binding"]
    if len(rows) != report["coverage"].get("closed_binding", 0):
        raise ValueError("Incorrect closed binding count")
    for row in rows:
        proof = row["closed"]
        hashes = row["emitted_sha256"]
        data = [row["runtime_path"], hashes, proof]
        encoded = json.dumps(data, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode()
        if (hashes[0] == hashes[1] or row["canonical_sha256"] != hashes[0]
                or row["paths"][0] != row["paths"][1]
                or row["closed_sha256"] != hashlib.sha256(encoded).hexdigest()):
            raise ValueError("Changed closed binding evidence")
        verify_binding_sites(proof)


def producer_spans(producer, lo, hi, modules, caller):
    if not producer:
        return None
    start, end = producer["declaration"]
    imported = producer.get("import")
    if imported:
        target = {"module": imported["module"], "binding": producer["name"]}
        if (not modules or imported["module"] >= len(modules)
                or any(side["imports"].get(imported["local"]) != target for side in caller["records"])
                or len(set(modules[imported["module"]]["emitted_sha256"])) != 1):
            raise ValueError("Unverified record source")
    elif not (end <= lo or start >= hi):
        raise ValueError("Overlapping producer and consumer")
    offset = hi - lo if not imported and start >= hi else 0
    previous = start
    literals = []
    for a, b in producer["literals"]:
        if not previous < a < b < end:
            raise ValueError("Invalid record exit ranges")
        previous = b
        literals.append((a-offset, b-offset))
    return producer["name"], imported, start-offset, end-offset, literals


def verify_binding_sites(proof, modules=None, caller=None):
    side = proof["parameter_side"]
    fields = set(proof["properties"])
    if type(side) is not int or "__proto__" in fields or proof["defaults"] > len(fields):
        raise ValueError("Invalid binding keys or parameter side")
    formal, local = proof["declarations"][side], proof["declarations"][1-side]
    start, end = proof["patterns"][side]
    other, stop = proof["patterns"][1-side]
    init, last = proof["initializer"]
    a, b = proof["input"]
    if not (formal[0] == local[0] < start == a < b < init < other < stop < last < local[1]
            and start < end < formal[1] and end-start == stop-other):
        raise ValueError("Invalid parameter relocation ranges")
    calls = []
    for (lo, hi), sites in zip(proof["declarations"], proof["sites"], strict=True):
        previous = -1
        normalized = []
        for site in sites:
            keys = site["keys"]
            call, finish = site["call"]
            first, final = site["argument"]
            if (not previous < call < first < final < finish or not (finish <= lo or call >= hi)
                    or keys != sorted(keys) or "__proto__" in keys or not fields.issubset(keys)
                    or (not proof["rest"] and len(keys) != len(fields))):
                raise ValueError("Invalid call or uncovered binding")
            previous = call
            offset = hi - lo if call >= hi else 0
            producer = producer_spans(site.get("producer"), lo, hi, modules, caller)
            normalized.append(([k-offset for k in (call, first, final, finish)], keys, producer))
        calls.append(normalized)
    if calls[0] != calls[1]:
        raise ValueError("Call sites disagree outside the declaration")


def verify_guarded_calls(report):
    rows = [row for row in report["changes"] if row["method"] == "guarded_calls"]
    if len(rows) != report["coverage"].get("guarded_calls", 0):
        raise ValueError("Incorrect guarded call count")
    for row in rows:
        proof = row["guarded"]
        hashes = row["emitted_sha256"]
        data = [row["runtime_path"], hashes, proof]
        encoded = json.dumps(data, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode()
        if (row["canonical_sha256"] != hashes[1 - proof["guarded_side"]] or hashes[0] == hashes[1]
                or row["guarded_sha256"] != hashlib.sha256(encoded).hexdigest()
                or proof["test"][0] >= proof["test"][1]):
            raise ValueError("Changed guard evidence")
        for site, selected in zip(proof["sides"], proof["selected"], strict=True):
            callees = {tuple(call["callee"]) for call in site["calls"]}
            targets = {tuple(site["helper"])}
            spans = [site["helper"], site["parameter"], selected]
            for call in site["calls"]:
                arg, span, origin = call["argument"], call["call"], call["origin"]
                if not span[0] < arg[0] < arg[1] < span[1]:
                    raise ValueError("Invalid argument range")
                spans.append(call["callee"])
                if origin["kind"] == "forward":
                    targets.add(tuple(origin["helper"]))
                spans.extend(value for key, value in origin.items() if key in ("test", "parameter", "helper"))
            if targets != callees or any(start >= end for start, end in spans):
                raise ValueError("Incomplete guarded call paths")


def verify_links(report):
    rows = [row for row in report["changes"] if row["method"] == "esm_links"]
    if len(rows) != report["coverage"].get("esm_links", 0):
        raise ValueError("Incorrect linked module count")
    for row in rows:
        links = row["links"]
        imports, indirect = links["imports"], links["indirect"]
        if (row["canonical_sha256"] != row["emitted_sha256"][0]
                or row["emitted_sha256"][0] == row["emitted_sha256"][1]
                or any(start >= end for start, end in links["ranges"])
                or links["ranges"][0][0] != links["ranges"][1][0]
                or len({entry["local"] for entry in imports}) != len(imports)
                or len({entry["exported"] for entry in indirect}) != len(indirect)
                or any(entry["request"] >= len(links["requests"]) for entry in imports + indirect)):
            raise ValueError("Invalid static module record evidence")


def verify_results(report, code):
    validators()["runtime"].validate(report)
    verify_replays(report)
    verify_links(report)
    verify_guarded_calls(report)
    verify_closed_bindings(report)
    coverage = report["coverage"]
    changes = report["changes"]
    statuses = [row["status"] for row in changes]
    different = statuses.count("NOT_EQUIVALENT")
    unresolved = sum(s not in SUCCESS for s in statuses) - different
    priority = ("TIMEOUT", "INCONCLUSIVE", "UNSUPPORTED", "NOT_EQUIVALENT", "SOLVER_VERIFIED")
    status = next((s for s in priority if s in statuses), "PROVEN_EQUIVALENT")
    expected = (status, 2 if unresolved else int(different > 0))
    if (len({row["runtime_path"] for row in changes}) != coverage["changed"]
            or len(changes) != coverage["changed"]
            or coverage["changed"] + coverage["unchanged"] != coverage["files"]
            or coverage["different"] != different or coverage["unresolved"] != unresolved
            or coverage["solver_verified"] != statuses.count("SOLVER_VERIFIED")
            or (report["status"], code) != expected):
        raise ValueError("Counts and runtime verdict disagree")


def verify(report, code, paths, base, candidate):
    verify_results(report, code)
    origin = {"kind": "git", "commit": base, "candidate": candidate, "root": WEB}
    changes = report["changes"]
    if (report["origin"] != origin or report["semantic_model"] != "isolated-esm-runtime-v3"
            or any(key.startswith("assume_") for key in report)
            or report["snapshot_sha256"][0] == report["snapshot_sha256"][1]
            or not paths or len(changes) != len(paths)
            or {row["paths"][0] for row in changes} != paths
            or any(row["paths"][0] != row["paths"][1] for row in changes)):
        raise ValueError("Git diff and runtime evidence disagree")


def supplement(report, repo, output, summary, *, home=None):
    def read_blob(spec):
        return git(repo, "cat-file", "blob", spec)

    pending = {row["runtime_path"] for row in report["changes"] if row["status"] == "UNSUPPORTED"}
    linked = {r["runtime_path"] for r in report["changes"] if r["method"] == "loading_replay"
              and r["status"] == "NOT_EQUIVALENT"}
    recorded = set()
    confirmed = {}
    coverage = report["coverage"]
    evidence_sets = [("route", confirm(report, read_blob)),
                     ("promise", confirm_promises(report, read_blob)), ("home", home)]
    for kind, evidence in evidence_sets:
        if evidence is None:
            continue
        if (evidence["status"] != "NOT_EQUIVALENT" or not evidence["counterexamples"]
                or any(evidence[k] != report[k] for k in ("origin", "compiler", "semantic_model", "assumptions"))):
            raise ValueError("Unbound web witness")
        for witness in evidence["counterexamples"]:
            path = witness["path"]
            if (path not in pending and path not in linked) or path in recorded or witness["original"] == witness["candidate"]:
                raise ValueError("Duplicate, stale or equal web observations")
            recorded.add(path)
            if path in pending:
                confirmed[path] = kind
            else:
                summary.setdefault("corroborated", {})[path] = kind
        data = (json.dumps(evidence, indent=2) + "\n").encode()
        (output / f"{kind}-witnesses.json").write_bytes(data)
        summary[f"{kind}_witnesses_sha256"] = hashlib.sha256(data).hexdigest()
    if confirmed:
        if len(pending) != coverage["unresolved"]:
            raise ValueError("Inconsistent web witness inventory")
        summary.update(native_coverage=coverage, native_status=report["status"], confirmed=confirmed)
        coverage = dict(coverage, unresolved=len(pending) - len(confirmed),
                        different=coverage["different"] + len(confirmed))
    return coverage


def gate(cli, repo, base, candidate, output):
    output.mkdir(parents=True)
    start = perf_counter()
    summary = {"schema_version": "parity.web-pr.v1", "base": base, "candidate": candidate,
               "status": "INCONCLUSIVE", "exit": 2}
    try:
        paths, blocked = inventory(repo, base, candidate)
        if blocked:
            summary.update(status="UNSUPPORTED", blocked=blocked)
        else:
            proc = subprocess.run([cli, "emission", "--runtime", "--routes", "--against", base,
                                   "--candidate", candidate, "--root", WEB],
                                  cwd=repo, capture_output=True, timeout=300)
            (output / "runtime.json").write_bytes(proc.stdout)
            summary["runtime_sha256"] = hashlib.sha256(proc.stdout).hexdigest()
            report = json.loads(proc.stdout)
            verify(report, proc.returncode, paths, base, candidate)
            status, code, coverage = report["status"], proc.returncode, report["coverage"]
            if status == "UNSUPPORTED":
                coverage = supplement(report, repo, output, summary)
                if coverage["unresolved"] == 0:
                    status, code = "NOT_EQUIVALENT", 1
            summary.update(status=status, exit=code, coverage=coverage,
                           scope=report["scope"], snapshot_sha256=report["snapshot_sha256"])
    except subprocess.TimeoutExpired:
        summary.update(status="TIMEOUT")
    except (ValueError, OSError, KeyError, TypeError, subprocess.CalledProcessError, ValidationError) as error:
        summary.update(error=type(error).__name__)
    summary["wall_s"] = perf_counter() - start
    (output / "summary.json").write_text(json.dumps(summary, indent=2) + "\n")
    return summary


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Check a web-only patch between two immutable Git snapshots.")
    parser.add_argument("--base", required=True)
    parser.add_argument("--candidate", required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    result = gate(ROOT / "target/release/parity", ROOT, args.base, args.candidate, args.output)
    print(json.dumps({key: result[key] for key in ("status", "exit", "coverage", "wall_s") if key in result}))
    raise SystemExit(result["exit"])
