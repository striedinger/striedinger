from copy import deepcopy
import json
import subprocess

from role_cases import here, roles


def group(left, right):
    return [('<div role="group">@</div>', left), ('<fieldset>@</fieldset>', right)]


cases = [
    group('<button>text</button>', '<button>label</button>'),
    group('<button role="slider"></button>', '<input type="range" />'),
    group('<button role="radio"></button>', '<button></button>'),
    group('<span><meter></meter></span>', '<span><meter></meter><meter></meter></span>'),
    group('<img alt="" />', '<picture><img alt="" /></picture>'),
    group('<picture></picture>', '<picture></picture>'),
    [('<span role="radiogroup">@</span>', '<button role="radio"></button>'),
     ('<div>@</div>', '<button></button>')],
    [('<div role="meter">@</div>', '<span></span>'),
     ('<div><meter></meter>@</div>', '<span></span>')],
    [('<div role="group"><span></span><span></span>@</div>', '<picture></picture>'),
     ('<fieldset>@</fieldset>', '<span></span>')],
    [('<div role="group"><button></button>@</div>', '<span></span>'),
     ('<fieldset>@<span></span><span></span></fieldset>', '<button></button>')],
]


def accepts(answer, visits):
    return answer == "all" or visits in answer["finite"]


def verify(check, rows):
    counts = {entry["role"]: entry for entry in check["counts"]}
    for pair in rows:
        n = pair[0]["visits"]
        a, b = (side["counts"] for side in pair)
        if pair[1]["visits"] != n or accepts(check["equal_at"], n) != (a == b):
            raise RuntimeError((pair, check))
        for i, role in enumerate(roles):
            if role not in counts:
                if a[i] or b[i]:
                    raise RuntimeError((role, pair))
                continue
            record = counts[role]
            expected = [record["fixed"][j] + n * record["per_visit"][j] for j in range(2)]
            if expected != [a[i], b[i]] or accepts(record["equal_at"], n) != (a[i] == b[i]):
                raise RuntimeError((role, record, pair))


def check_list_queries(cli, folder, validator):
    roots = [folder / "lists" / side for side in ("before", "after")]
    for i, root in enumerate(roots):
        root.mkdir(parents=True)
        for n, pair in enumerate(cases):
            fixed, item = pair[i]
            child = ("{xs.map(x=>" + item + ")}" if i else
                     "{xs.map(function row(x){const label=x;return " + item + "})}")
            body = "export function Items({xs}){return " + fixed.replace("@", child) + "}"
            (root / f"case{n}.tsx").write_text(body)
    result = subprocess.run([cli, "emission", "--runtime", *roots], capture_output=True, timeout=60)
    report = json.loads(result.stdout)
    validator.validate(report)
    pairs = report["list_checks"]["pairs"]
    if result.returncode != 2 or report["coverage"]["unresolved"] != len(cases) or len(pairs) != len(cases):
        raise RuntimeError(report["coverage"])
    script = (here / "list-queries.js.fixture").read_text()
    output = subprocess.check_output(["node", "-e", script], timeout=60, text=True,
                                     input=json.dumps(dict(cases=cases, roles=roles)))
    observations = json.loads(output)
    names = set()
    for row in pairs:
        tree = report["subtree_checks"]["pairs"][row["subtree_pair"]]
        if tree["check"]["unsupported"]["reason"] != "unsupported_child":
            raise RuntimeError(tree)
        role = report["role_checks"]["pairs"][tree["role_pair"]]
        name = report["host_changes"]["files"][role["file"]]["runtime_path"]
        names.add(name)
        verify(row["check"], observations[int(name[4:-3])])
    if len(names) != len(cases):
        raise RuntimeError(names)
    for key in ("rule", "subtree_checks", "status", "equal_at", "assumptions"):
        altered = deepcopy(report)
        section = altered["list_checks"]
        if key == "subtree_checks":
            del altered[key]
        elif key == "status":
            section[key] = "PROVEN_EQUIVALENT"
        elif key == "equal_at":
            section["pairs"][0]["check"][key] = {"finite": [0, 1]}
        else:
            del section[key]
        if validator.is_valid(altered):
            raise RuntimeError(f"Accepted altered list evidence for {key}")
    print("Checked", len(cases), "mapped JSX pairs against dense and sparse arrays and Testing Library")
