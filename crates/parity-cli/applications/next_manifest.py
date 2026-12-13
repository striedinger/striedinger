"""Audit candidate Next.js App Router entry points against a trusted Parity project report."""
import argparse
from hashlib import sha256
import json
from pathlib import Path
import re


def unique_object(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError(f"Duplicate JSON key {key}")
        result[key] = value
    return result


def read(root, name):
    path = root / name
    if Path(name).is_absolute() or not path.is_relative_to(root) or path.resolve() != path or not path.is_file():
        raise ValueError(f"Invalid local file {name}")
    return path.read_bytes()


def inventory(report, project):
    if report["schema_version"] != "parity.application.v1":
        raise ValueError("Expected a project report")
    evidence = report["project"]
    config = evidence["config_sha256"][1]
    if sha256(read(project, "tsconfig.json")).hexdigest() != config:
        raise ValueError("Changed tsconfig.json")
    files = {}
    manifest = {"tsconfig.json": ("tsconfig.json", config)}
    for item in report["files"]:
        snapshot = item["snapshots"][1]
        if snapshot is None:
            continue
        key = item["path"]
        path = snapshot["path"]
        digest = sha256(read(project, path)).hexdigest()
        if key in files or digest != snapshot["sha256"]:
            raise ValueError(f"Duplicate or changed candidate {key}")
        files[key] = item
        manifest[key] = path, digest
    triples = [[key, *values] for key, values in sorted(manifest.items())]
    encoded = json.dumps(triples, separators=(",", ":"), ensure_ascii=False).encode()
    if sha256(encoded).hexdigest() != report["snapshot_sha256"][1]:
        raise ValueError("Candidate snapshot mismatch")
    for key, module in evidence["graphs"][1]["modules"].items():
        if key not in files or files[key]["snapshots"][1]["path"] != module["source"]:
            raise ValueError(f"Missing or inconsistent module {key}")
    return files


def candidates(emitted, roots, modules, files):
    choices = {}
    if not emitted.startswith("app/") or any(part in ("", ".", "..") for part in emitted.split("/")):
        return choices
    for prefix in ("", "src/"):
        direct = prefix + emitted
        if direct in roots:
            choices[direct] = "direct"
        if not direct.endswith("/route.js"):
            continue
        stem = direct.removesuffix("/route.js")
        folder, name = stem.rsplit("/", 1)
        names = {"manifest.webmanifest": "manifest", "sitemap.xml": "sitemap", "robots.txt": "robots"}
        if name in ("opengraph-image", "twitter-image", "apple-icon", "icon"):
            names[name] = name
        if name in names:
            metadata = f"{folder}/{names[name]}.js"
            if metadata in modules:
                choices[metadata] = "metadata_convention"
        if stem in files and stem not in modules:
            choices[stem] = "asset_convention"
    return choices


def footprint(start, modules, files):
    visited = set()
    queue = [start]
    unresolved = gaps = 0
    while queue:
        key = queue.pop()
        if key in visited:
            continue
        visited.add(key)
        node = modules[key]
        gaps += int(node["diagnostic"] is not None)
        for request in node["requests"]:
            if request["target"] is None:
                unresolved += 1
            elif request["target"] not in modules:
                raise ValueError("Unknown dependency target")
            else:
                queue.append(request["target"])
    verified = sorted(p for p in visited if files[p]["status"] == "SOLVER_VERIFIED")
    counts = {scope: sum(entry["status"] == "SOLVER_VERIFIED" for path in visited
                         for entry in files[path].get(scope, {}).get("entries", []))
              for scope in ("module", "isolated", "locals")}
    return {"modules": len(visited), "unindexed": gaps, "unresolved_requests": unresolved,
            "verified_modules": verified, "verified_declarations_by_scope": counts}


def audit(report, directory):
    project = directory.resolve()
    files = inventory(report, project)
    graph = report["project"]["graphs"][1]
    modules = graph["modules"]
    roots = set(graph["route_roots"])
    affected = set(report["project"]["affected"])
    if not roots.issubset(modules):
        raise ValueError("Missing route module")
    validator = read(project, ".next/types/validator.ts")
    imports = re.findall(r'typeof import\("\.\./\.\./((?:src/)?app/[^"]+\.js)"\)', validator.decode())
    typed = {p for p in roots if p.endswith(("/page.js", "/route.js", "/layout.js"))}
    if not imports or len(set(imports)) != len(imports):
        raise ValueError("Missing or ambiguous Next typegen inventory")
    manifest = read(project, ".next/server/app-paths-manifest.json")
    entries = json.loads(manifest, object_pairs_hook=unique_object)
    if not isinstance(entries, dict) or not entries or not all(isinstance(v, str) for v in entries.values()):
        raise ValueError("Expected a nonempty App Router manifest of emitted paths")
    routes = {}
    matched = set()
    counts = {}
    for route, emitted in sorted(entries.items()):
        choices = candidates(emitted, roots, modules, files)
        if len(choices) != 1:
            kind = "ambiguous" if choices else "unmatched"
            result = {"candidates": sorted(choices)}
        else:
            key, kind = next(iter(choices.items()))
            matched.add(key)
            result = {"source": files[key]["snapshots"][1]["path"], "file_status": files[key]["status"],
                      "listed_in_affected": key in affected}
            if key in modules:
                result["static_imports"] = footprint(key, modules, files)
        counts[kind] = counts.get(kind, 0) + 1
        routes[route] = {"emitted": emitted, "mapping": kind, **result}
    direct = {p for p in roots if p.endswith(("/page.js", "/route.js"))}
    return {"schema_version": "parity.next-inventory.v1", "application_status": report["status"],
            "snapshot_sha256": report["snapshot_sha256"][1],
            "manifest_sha256": sha256(manifest).hexdigest(), "typegen_sha256": sha256(validator).hexdigest(),
            "typegen_imports": len(imports), "missing_from_typegen": sorted(typed - set(imports)),
            "missing_from_graph": sorted(set(imports) - typed), "missing_from_manifest": sorted(direct - matched),
            "manifest_entries": len(entries), "counts": counts, "routes": routes,
            "scope": "Diagnostic only. Assumes a trusted project report and fresh matching build. Static import counts include the source itself and literal dynamic imports. They overlap across routes and omit implicit framework edges. Mapping a filename does not verify runtime routing, rendering or bundle behavior."}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("report", type=Path)
    parser.add_argument("candidate", type=Path)
    args = parser.parse_args()
    data = json.loads(args.report.read_bytes(), object_pairs_hook=unique_object)
    print(json.dumps(audit(data, args.candidate), indent=2))
