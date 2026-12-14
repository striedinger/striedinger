from copy import deepcopy
import json
import subprocess

from role_cases import here, roles
from static_render_cases import check_fixture_markup, compile_fixtures


cases = [
    ("a", '<img alt={a} />', '<picture><img alt={a} /></picture>'),
    ("ab", '<img alt={a} />', '<picture><img alt={b} /></picture>'),
    ("a", '<img alt={a} />', '<picture></picture>'),
    ("a", '<div role="region"></div>', '<section aria-label={a}></section>'),
    ("", '<div role="meter"><div></div></div>', '<div><meter></meter><div></div></div>'),
    ("", '<span role="slider"></span>', '<div><input type="range" /></div>'),
    ("", '<span role="progressbar"></span>', '<div><progress hidden></progress></div>'),
    ("", '<div role="group"><img alt="" /></div>', '<fieldset><img alt="" /></fieldset>'),
    ("", '<canvas role="img"></canvas>', '<canvas>text</canvas>'),
    ("", '<img alt="" />', '<picture><img alt="" /><img alt="" /></picture>'),
    ("a", '<label><img alt={a} /><img alt={a} /></label>', '<picture><img alt={a} /><img alt={a} /></picture>'),
    ("ab", '<label><img alt={a} /><img alt={b} /></label>', '<picture><img alt={b} /><img alt={a} /></picture>'),
    ("ab", '<label><img alt={a} /><img alt={a} /></label>', '<picture><img alt={b} /><img alt={b} /></picture>'),
    ("", '<picture></picture>', '<label></label>'),
]


def relation(outcomes):
    return "same" if all(outcomes) else "undetermined" if any(outcomes) else "different"


def verify(check, observations):
    equal = [x == y for x, y in observations]
    expected = dict(equal_mask=equal.index(True) if any(equal) else None,
                    different_mask=equal.index(False) if not all(equal) else None)
    if (check["assignments"] != len(equal) or check["witnesses"] != expected or
            check["relation"] != relation(equal)):
        raise RuntimeError((check, expected))
    counts = []
    for slot, role in enumerate(roles):
        sides = [[pair[i][slot] for pair in observations] for i in range(2)]
        ranges = [[min(side), max(side)] for side in sides]
        if any(max(side) for side in sides):
            counts.append(dict(role=role, ranges=ranges,
                               relation=relation([x == y for x, y in zip(*sides, strict=True)])))
    if check["counts"] != counts:
        raise RuntimeError((check, counts))


def check_subtree_queries(cli, folder, validator, emission):
    roots = [folder / "subtrees" / side / "source" for side in ("before", "after")]
    for i, root in enumerate(roots):
        root.mkdir(parents=True)
        for n, case in enumerate(cases):
            body = 'export function Screen({a,b}){return ' + case[1 + i] + '}'
            (root / f"case{n}.tsx").write_text(body)
        (root / "guard.tsx").write_text('export function View(){return ' +
                                       ('<div><Other /></div>' if i else '<span />') + '}')
    result = subprocess.run([cli, "emission", "--runtime", *roots], capture_output=True, timeout=60)
    report = json.loads(result.stdout)
    validator.validate(report)
    compile_fixtures(roots, emission)
    check_fixture_markup(report, roots, len(cases))
    rows = report["subtree_checks"]["pairs"]
    if result.returncode != 2 or report["coverage"]["unresolved"] != 1 or report["coverage"]["different"] != len(cases):
        raise RuntimeError(report["coverage"])
    script = (here / "subtree-queries.js.fixture").read_text()
    output = subprocess.check_output(["node", "-e", script], timeout=30, text=True,
                                     input=json.dumps(dict(cases=cases, roles=roles)))
    observations = json.loads(output)
    names = set()
    for index, row in enumerate(rows):
        if row["role_pair"] != index:
            raise RuntimeError(row)
        role = report["role_checks"]["pairs"][index]
        name = report["host_changes"]["files"][role["file"]]["runtime_path"]
        names.add(name)
        if name == "guard.js":
            if row["check"]["unsupported"]["reason"] != "unsupported_child":
                raise RuntimeError(row)
        else:
            verify(row["check"], observations[int(name[4:-3])])
    if len(names) != len(cases) + 1:
        raise RuntimeError(names)
    for key in ("rule", "role_checks", "status", "relation", "witnesses"):
        altered = deepcopy(report)
        section = altered["subtree_checks"]
        if key == "role_checks":
            del altered[key]
        elif key == "rule":
            section[key]["sha256"] = "0" * 64
        elif key == "status":
            section[key] = "PROVEN_EQUIVALENT"
        else:
            del section["pairs"][0]["check"][key]
        if validator.is_valid(altered):
            raise RuntimeError(f"Accepted altered subtree evidence for {key}")
    print("Checked", len(cases), "JSX subtrees and", sum(map(len, observations)), "joint assignments against Testing Library")
