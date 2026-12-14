from copy import deepcopy
import hashlib
import json
from pathlib import Path
import subprocess

from static_render_cases import check_fixture_markup


here = Path(__file__).resolve().parent
roles = ("button checkbox dialog figure generic grid group img listbox meter presentation "
         "progressbar radio radiogroup region row search slider status textbox alert heading").split()


def check_role_queries(cli, folder, validator, emission):
    roots = [folder / "roles" / side / "source" for side in ("before", "after")]
    fixtures = [(tag, {}) for tag in ("canvas div span fieldset button dialog figure output meter "
                                      "progress tr label search picture section img").split()]
    fixtures.extend(("div", {"role": name}) for name in roles)
    fixtures.extend([
        ("input", {"type": "range"}), ("img", {"alt": ""}), ("img", {"alt": "Detail"}),
        ("img", {"alt": None}), ("section", {"aria-label": ""}), ("section", {"aria-label": " "}),
        ("section", {"aria-labelledby": "heading"}), ("section", {"aria-label": None}),
        ("section", {"aria-label": None, "aria-labelledby": None}),
        ("section", {"aria-label": "fixed", "aria-labelledby": None}),
        ("img", {"role": "checkbox", "alt": ""}), ("canvas", {"role": "img"}),
    ])
    pairs = [(case, ("div", {"role": "region"}) if case[0] == "section" else
              ("span", {"role": "img"}) if case[0] == "img" else ("fieldset", {"role": "group"}))
             for case in fixtures]
    for i, root in enumerate(roots):
        root.mkdir(parents=True)
        for n, pair in enumerate(pairs):
            tag, attrs = pair[i]
            fields = " ".join(f'{key}={json.dumps(value) if value is not None else "{label}"}'
                              for key, value in attrs.items())
            code = f'export function Screen({{label}}){{return <{tag} {fields} />}}'
            (root / f"case{n}.tsx").write_text(code)
        (root / "conditional.tsx").write_text(
            'export function Guard({show}) {return show ? <canvas ' +
            ('' if i else 'role="img"') + ' /> : null}')
        (root / "spread.tsx").write_text(
            'export function Spread(props) {return <' + ('span' if i else 'div') + ' {...props} />}')
        config = root.parent / "config.json"
        config.write_text(json.dumps({"files": sorted(f"source/{f.name}" for f in root.glob("*.tsx")),
                                      "compilerOptions": emission["properties"]["compiler"]["const"]["options"]}))
        subprocess.run(["pnpm", "exec", "tsc", "-p", config], check=True, timeout=60)

    run = subprocess.run([cli, "emission", "--runtime", *roots], capture_output=True, timeout=60)
    report = json.loads(run.stdout)
    validator.validate(report)
    check_fixture_markup(report, roots, 16)
    section = report["role_checks"]
    if (run.returncode != 2 or report["status"] != "UNSUPPORTED" or
            len(section["pairs"]) != len(pairs) + 2 or report["coverage"]["unresolved"] != len(pairs) + 2 - 16):
        raise RuntimeError(report["coverage"])
    probe = json.dumps(dict(pairs=pairs, roles=roles, versions=section["versions"]))
    output = subprocess.check_output(["node", "-e", (here / "role-queries.js.fixture").read_text()],
                                     input=probe, text=True, timeout=30)
    observed = json.loads(output)
    for item in section["pairs"]:
        file = report["host_changes"]["files"][item["file"]]
        name = file["runtime_path"]
        check = item["check"]
        if name == "conditional.js":
            if item["return_pair"] is not None or check["relation"] != "different":
                raise RuntimeError(item)
            continue
        if name == "spread.js":
            if check["relation"] != "unsupported" or check["reason"] != "unknown_props":
                raise RuntimeError(item)
            continue
        parent = report["host_returns"]["pairs"][item["return_pair"]]
        if any(parent[key] != item[key] for key in ("file", "site")):
            raise RuntimeError(parent)
        n = int(name[4:-3])
        for i, side in enumerate(check["sides"]):
            raw = (roots[i].parent / "out" / name).read_bytes()
            if hashlib.sha256(raw).hexdigest() != file["emitted_sha256"][i]:
                raise RuntimeError(file)
            for attr in side["attributes"]:
                if attr["state"] == "absent":
                    if attr["span"] is not None or attr["name"] in pairs[n][i][1]:
                        raise RuntimeError(attr)
                    continue
                token = raw[slice(*attr["span"])]
                if (b"label" if attr["state"] == "dynamic" else json.dumps(pairs[n][i][1][attr["name"]]).encode()) != token:
                    raise RuntimeError(attr)
            if set(side["possible"]) != set(observed[n][i]):
                raise RuntimeError((pairs[n], side, observed[n][i]))
        outcomes = {a == b for a in observed[n][0] for b in observed[n][1]}
        expected = "same" if outcomes == {True} else "different" if outcomes == {False} else "undetermined"
        if check["relation"] != expected:
            raise RuntimeError((item, expected))
    for key in ("host_returns", "host_changes", "rule", "versions", "relation", "scope", "status"):
        altered = deepcopy(report)
        block = altered["role_checks"]
        if key in ("host_returns", "host_changes"):
            del altered[key]
        elif key == "relation":
            block["pairs"][0]["check"][key] = "PROVEN_EQUIVALENT"
        elif key == "status":
            block[key] = "PROVEN_EQUIVALENT"
        elif key == "scope":
            block[key] = "Application accessibility"
        else:
            del block[key]
        if validator.is_valid(altered):
            raise RuntimeError(f"Accepted altered role evidence for {key}")
    print("Checked", len(pairs), "JSX role pairs against Testing Library, attribute ranges and conditional returns")
