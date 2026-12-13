from copy import deepcopy
import json

from repair_routes import compare
from repair_search import candidates, search, variants


BEFORE = """interface Props { text: string }
export function Card({text}: Props) {
  return <div
    title="😀"
    // preserve attribution
    payload={text}
  />;
}
"""
AFTER = """interface Props { readonly text: string }
export function Card({text}: Props) {
  return <div title="😀" payload={text + "!"}/>;
}
"""


def reject(action):
    try:
        action()
    except ValueError:
        return
    raise RuntimeError("Accepted incomplete repair evidence")


def check_repair(cli, folder, validator):
    base = folder / "repair"
    pairs = {"card.tsx": (BEFORE, AFTER.replace('text + "!"', "text") + "export const changed = true;\n")}
    output = base / "trials.json"
    winners, stats = search(pairs, base, lambda roots: compare(cli, roots, validator, output))
    text, info = winners["card.tsx"]
    if (text != pairs["card.tsx"][1].split("export const")[0] or info["method"] != "layout_identity"
            or len(info["restored_ranges"]) != 1 or stats["parsed"] < 2):
        raise RuntimeError(winners)
    report = json.loads(output.read_bytes())
    row, = [r for r in report["changes"] if r["runtime_path"] == info["trial"] + ".js"]
    if row["layout"]["model"] != "esm-property-comment-v1":
        raise RuntimeError("Incorrect layout rule")
    for key in ("model", "edits", "kind"):
        changed = deepcopy(report)
        layout = changed["changes"][report["changes"].index(row)]["layout"]
        if key == "model":
            layout[key] = "esm-layout-v1"
        elif key == "edits":
            layout[key] = [[], []]
        else:
            layout["edits"][0][0]["kind"] = "member_break"
        if validator.is_valid(changed):
            raise RuntimeError("Mislabeled repair layout")
    for case in ("missing", "stale", "unsupported"):
        bad = deepcopy(report)
        if case == "missing":
            bad["changes"].pop()
        elif case == "stale":
            bad["changes"][0]["source_sha256"][1] = "0" * 64
        else:
            for change in bad["changes"]:
                change["status"] = "UNSUPPORTED"
        reject(lambda: search(pairs, base / case, lambda _: bad))
    reject(lambda: candidates({"a.ts": ("x", "y")} | {f"x{i}.ts": ("a", "b") for i in range(8)}))
    reject(lambda: list(variants("a" * 65537, "b")))
    reject(lambda: list(variants("x", "x")))
    failing = {"a.tsx": (BEFORE, "export const added = true;\n" + AFTER.replace("readonly ", ""))}
    reject(lambda: search(failing, base / "mutation", lambda roots: compare(
        cli, roots, validator, base / "mutation.json")))
    print("Checked repair search, bounded rollback, emitted JSX property comments and rejected stale evidence")
