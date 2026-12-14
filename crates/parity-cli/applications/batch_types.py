from pathlib import Path
import re
import subprocess
from time import monotonic

from home_gate import ROOT, digest
from resolution import trace


CHECKER = ROOT / "node_modules/.bin/tsrs"
LIMIT = 32
LOCATION = re.compile(r"^(\s*)(\S+):(\d+):(\d+) - (.*)$")


def diagnostics(code, raw):
    if code == 0 and not raw.strip():
        return {}, set()
    if code != 2:
        raise ValueError("Unexpected typecheck exit or output")
    text = re.sub(r"\x1b\[[\d;]*m", "", raw.decode())
    errors = {}
    locations = set()
    for line in text.splitlines():
        match = LOCATION.fullmatch(line)
        if not match:
            continue
        indent, path, row, col, message = match.groups()
        if not indent:
            error = re.match(r"error (TS\d+):", message)
            if not error:
                raise ValueError("Unrecognized compiler diagnostic")
            errors[(path, int(row), int(col), error[1])] = message
        locations.add(path)
    if not errors:
        raise ValueError("Typecheck failed without source locations")
    return errors, locations


def providers(web, errors, selected):
    failed = {str(web / path): path for path, *_ in errors}
    edges = {path: set() for path in failed.values()}
    for (source, _), target in trace(web).items():
        if source in failed and Path(target).is_relative_to(web):
            path = Path(target).relative_to(web).as_posix()
            if path in selected:
                edges[failed[source]].add(path)
    return edges


def infer(errors, edges, probe):
    candidates = sorted(set().union(*edges.values()))
    if not 1 <= len(candidates) <= 256:
        raise ValueError("No eligible dependency group within budget")
    masks = dict.fromkeys(errors, 0)
    for bit in range(len(candidates).bit_length()):
        group = {path for i, path in enumerate(candidates, 1) if i & (1 << bit)}
        remaining = probe(group)
        for error in masks.keys() - remaining.keys():
            masks[error] |= 1 << bit
    proposed = set()
    for (path, *_), index in masks.items():
        if 1 <= index <= len(candidates) and candidates[index - 1] in edges[path]:
            proposed.add(candidates[index - 1])
        else:
            proposed.update(edges[path])
    return proposed


def install(web, sources, paths):
    for name in sorted(paths):
        (web / name).write_bytes((sources / name).read_bytes())


def select(web, before, after, initial, env, output):
    selected = set(initial)
    runs = []
    excluded = {}

    def check(group, retry=None):
        if len(runs) >= LIMIT:
            raise ValueError("Typecheck budget exhausted")
        start = monotonic()
        proc = subprocess.run([CHECKER, "--noEmit", "--incremental", "false",
                               "--pretty", "true"], cwd=web, env=env, capture_output=True, timeout=120)
        raw = proc.stdout + proc.stderr
        log = f"types-{len(runs)}.log"
        (output / log).write_bytes(raw)
        errors, locations = diagnostics(proc.returncode, raw)
        runs.append({"count": len(selected - group) + int(retry is not None), "retry": retry, "trial_restorations": sorted(group),
                     "diagnostics": sorted(errors), "exit": proc.returncode, "log": log,
                     "sha256": digest(raw), "seconds": monotonic() - start})
        return errors, locations

    def trial(group):
        install(web, before, group)
        try:
            return check(group)[0]
        finally:
            install(web, after, group)

    install(web, after, selected)
    while selected:
        errors, locations = check(set())
        if not errors:
            for path in sorted(excluded):
                if len(runs) >= LIMIT - 1:
                    break
                install(web, after, [path])
                failure, _ = check(set(), path)
                if failure:
                    install(web, before, [path])
                    excluded[path]["retry"] = len(runs) - 1
                else:
                    selected.add(path)
                    del excluded[path]
            if check(set())[0]:
                raise ValueError("Restored set failed the final typecheck")
            return selected, excluded, runs
        index = len(runs) - 1
        undo = locations & selected
        reason = "diagnostic_location"
        if not undo:
            edges = providers(web, errors, selected)
            runs[index]["imports"] = {key: sorted(names) for key, names in sorted(edges.items())}
            undo = infer(errors, edges, trial)
            reason = "dependency_trial"
        if not undo or not undo <= selected:
            raise ValueError("No progress on remaining type errors")
        for path in sorted(undo):
            excluded[path] = {"reason": reason, "run": index}
        install(web, before, undo)
        selected -= undo
    raise ValueError("Empty type-compatible selection")
