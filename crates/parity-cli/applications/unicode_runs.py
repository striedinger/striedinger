from copy import deepcopy
import hashlib
import json
from pathlib import Path
import subprocess


here = Path(__file__).resolve().parent
patterns = [r"[^a-z\d]+", r"[^\u0000-\uD7FF\uE000-\uFFFF]+", r"\W+", r"\D+", r"\S+", ".+"]


tails = [r"^\[(.*)\]$", r"%.*$", r"id=(.*)!$", r"ab.*ab$"]


def check_unicode_runs(cli, folder, validator, emission):
    base = folder / "unicode-runs"
    roots = [base / side / "source" for side in ("left", "right")]
    string = "--assume-string-intrinsics"
    regexp = "--assume-regexp-intrinsics"
    array = "--assume-array-intrinsics"
    for i, root in enumerate(roots):
        root.mkdir(parents=True)
        flag = "u" if i else ""
        source = []
        for n, pattern in enumerate(patterns):
            local = f"/{pattern}/{flag}"
            repeated = f"/{pattern}/g{flag}"
            source.append(f"""
export function erase{n}(s: string) {{
    return s.replaceAll(/{pattern[:-1]}/g{flag}, "");
}}
export function run{n}(s: string, sub) {{
    const hit = {local}.exec(s);
    return [{local}.test(s), hit?.index, hit?.[0], s.match({repeated}), s.split({local}),
            s.replace({local}, "[$&]"), s.replaceAll({repeated}, sub)];
}}
""")
        for n, pattern in enumerate(tails):
            local = f"/{pattern}/{flag}"
            source.append(f"""
export function tail{n}(s: string, sub) {{
    const hit = {local}.exec(s);
    return [hit?.index, hit?.[0], hit?.[1], s.replace({local}, sub)];
}}
""")
        (root / "entry.mts").write_text("".join(source))
        config = root.parent / "config.json"
        config.write_text(json.dumps({"files": ["source/entry.mts"],
                                      "compilerOptions": emission["properties"]["compiler"]["const"]["options"]}))
        subprocess.run(["pnpm", "exec", "tsc", "-p", config], check=True, timeout=60)

    def compare(*flags, verified=False):
        proc = subprocess.run([cli, "emission", "--runtime", *flags, *roots],
                              capture_output=True, timeout=30)
        report = json.loads(proc.stdout)
        validator.validate(report)
        expected = (0, "PROVEN_EQUIVALENT") if verified else (2, "UNSUPPORTED")
        if not flags:
            expected = (1, "NOT_EQUIVALENT")
        if (proc.returncode, report["status"]) != expected:
            raise RuntimeError(report)
        return report

    dispatch, = compare()["changes"]
    if (dispatch["method"] != "dispatch_replay" or dispatch["replay"]["methods"] != ["replaceAll"]
            or [site["unicode"] for site in dispatch["replay"]["sites"]] != [False, True]):
        raise RuntimeError("Missing Unicode flag distinction for an ordinary receiver")
    compare(regexp)
    proof = compare(string, verified=True)
    row, = proof["changes"]
    sites = row["regexp_sites"]
    if len(sites) != 7 * len(patterns) + 2 * len(tails) or any(site.get("run_model") != "unicode-runs-v1" for site in sites):
        raise RuntimeError(sites)
    deletions = [s for s in sites if "empty_replacements" in s]
    if len(deletions) != len(patterns):
        raise RuntimeError("Missing empty replacement sites")
    for root, index in zip(roots, [0, 1], strict=True):
        data = (root.parent / "out/entry.mjs").read_bytes()
        for site in deletions:
            start, end = site["empty_replacements"][index]
            if data[start:end] != b'""':
                raise RuntimeError("Wrong replacement offsets")
    for key, value in [("method", "match"), ("empty_replacements", []), ("run_model", None)]:
        altered = deepcopy(proof)
        site = altered["changes"][0]["regexp_sites"][sites.index(deletions[0])]
        if value is None:
            del site[key]
        else:
            site[key] = value
        if validator.is_valid(altered):
            raise RuntimeError(f"Invalid deletion evidence for {key}")
    matched = [s for s in sites if "dot_tail" in s]
    if len(matched) != 2 * len(tails):
        raise RuntimeError(matched)
    for edit in ({"prefix_units": 0}, {"suffix_units": 33}, {"captured": None}):
        altered = deepcopy(proof)
        altered["changes"][0]["regexp_sites"][-1]["dot_tail"].update(edit)
        if validator.is_valid(altered):
            raise RuntimeError(edit)
    script = here.parents[1] / "parity-core/proofs/UnicodeRuns.lean"
    if proof["unicode_run_rule"]["sha256"] != hashlib.sha256(script.read_bytes()).hexdigest():
        raise RuntimeError(proof["unicode_run_rule"])
    for key in ("sha256", "checked_during_emission", "model", "rule", "site"):
        altered = deepcopy(proof)
        if key == "rule":
            del altered["unicode_run_rule"]
        elif key == "site":
            altered["changes"][0]["regexp_sites"][0]["run_model"] = "unknown"
        else:
            altered["unicode_run_rule"][key] = True
        if validator.is_valid(altered):
            raise RuntimeError(f"Accepted altered Unicode rule for {key}")
    driver = base / "run.mjs"
    driver.write_bytes((here / "unicode-runs.js.fixture").read_bytes())
    for engine in (["node", "--permission", f"--allow-fs-read={base}"], ["bun"]):
        subprocess.run([*engine, driver], check=True, cwd=base, timeout=30)

    for i, root in enumerate(roots):
        arg = "function forward(x) {return test(x)}" if i else "test"
        flag = "u" if i else ""
        (root / "entry.mts").write_text(f"""
function test(x) {{return /[^a]+/{flag}.test(x)}}
export function run(xs) {{return xs.filter({arg})}}
""")
    pending = compare(regexp)
    mixed = compare(regexp, array, verified=True)
    for data, section in [(pending, pending["array_callback_scan"]["obligations"]), (mixed, mixed["changes"])]:
        site, = section[0]["composition"]["regexp_sites"]
        if site["run_model"] != "unicode-runs-v1" or validator.is_valid({k: v for k, v in data.items()
                                                                        if k != "unicode_run_rule"}):
            raise RuntimeError(site)
    for root in roots:
        path = root / "entry.mts"
        path.write_text(path.read_text().replace("[^a]+", "[^a]+?"))
    compare(string, array)
