from hashlib import sha256
import json
import subprocess

from browser_cases import reject
from web_audit import inventory


def check_routes(cli, folder, validator):
    roots = [folder / "route-index" / name for name in ("before", "after")]
    for i, root in enumerate(roots):
        files = {
            "app/(site)/page.tsx": 'import "./cycle"; export default function Page(){return <main/>}',
            "app/(site)/cycle.ts": 'import "./page"; export * from "../barrel";',
            "app/barrel.ts": 'export * from "./locale";',
            "app/locale.ts": "export const locale=1;",
            "app/layout.ts": 'import "./theme";',
            "app/theme.ts": f"export const color={i};",
            "app/api/route.ts": 'export const read = () => import("./data");',
            "app/api/data.ts": "export const key=1;",
            "app/api/next.ts": "export const key=2;",
            "app/api/loading.ts": f"export const count={i};",
            "app/check/route.ts": 'export { read } from "./input";',
            "app/check/input.ts": 'export function read({x = get()' + ("," if i else "") + '}) {return x}',
            "app/orphan.ts": f"throw {i}",
            "app/" + ("added" if i else "removed") + "/page.ts": 'import("./missing")',
        }
        if i:
            files["app/api/route.ts"] = files["app/api/route.ts"].replace("data", "next")
            files["app/(site)/error.ts"] = 'export {error} from "lib";'
        for name, text in files.items():
            path = root / name
            path.parent.mkdir(exist_ok=True, parents=True)
            path.write_text(text)

    def compare(flags):
        result = subprocess.run([cli, "emission", "--runtime", *flags, *roots], capture_output=True, timeout=90)
        report = json.loads(result.stdout)
        validator.validate(report)
        if report["status"] != "UNSUPPORTED" or result.returncode != 2:
            raise RuntimeError(report.get("diagnostic"))
        return report

    plain = compare([])
    indexed = compare(["--routes"])
    if "routes" in plain or any(plain[k] != indexed[k] for k in ("changes", "coverage", "emitted_snapshot_sha256")):
        raise RuntimeError("Route indexing changed verification evidence")
    routes = indexed["routes"]
    rows = {row["path"]: row for row in routes["by_entry"]}
    if (len(rows) != 5 or rows["app/added/page.js"]["present"] != [False, True]
            or rows["app/removed/page.js"]["present"] != [True, False]
            or rows["app/(site)/page.js"]["unresolved"] != ["app/(site)/error.js", "app/theme.js"]
            or routes["unattributed"] != ["app/api/loading.js", "app/orphan.js"]):
        raise RuntimeError(routes)
    for row in rows.values():
        if [sha is not None for sha in row["emitted_closure_sha256"]] != row["present"]:
            raise RuntimeError("Missing or spurious route digest")
    helper, = (c for c in indexed["changes"] if c["runtime_path"] == "app/check/input.js")
    check = rows["app/check/route.js"]
    pair = check["emitted_closure_sha256"]
    if helper["method"] != "binding_identity" or pair[0] == pair[1] or check["unresolved"]:
        raise RuntimeError("Normalized away a raw dependency change")
    route = sha256(b'export { read } from "./input";\n').hexdigest()
    for i, side in enumerate(routes["trees"]):
        manifest = [["app/check/input.js", helper["emitted_sha256"][i]], ["app/check/route.js", route]]
        if sha256(json.dumps(manifest, separators=(",", ":")).encode()).hexdigest() != pair[i]:
            raise RuntimeError("Unchanged route or changed helper omitted from digest")
        modules = side["entries"]["app/api/route.js"]["modules"]
        if modules != ["app/api/next.js" if i else "app/api/data.js", "app/api/route.js"]:
            raise RuntimeError(modules)
    if rows["app/api/route.js"]["modules"] != 3:
        raise RuntimeError(rows)
    confirmed = {"app/theme.js": "fixture"}
    audit = inventory(indexed, confirmed)
    projected = {row["path"]: row for row in audit["by_entry"]}
    if (projected["app/(site)/page.js"]["different"] != ["app/theme.js"]
            or projected["app/(site)/page.js"]["unresolved"] != ["app/(site)/error.js"]
            or audit["unresolved_without_entry"] != routes["unattributed"]):
        raise RuntimeError("Incorrect web audit attribution")
    reject(inventory, indexed, {"app/check/input.js": "fixture"})
    for edit in (dict(unattributed=[]), dict(by_entry=routes["by_entry"][1:]),
                 dict(by_entry=[dict(row, changed=[]) for row in routes["by_entry"]])):
        reject(inventory, dict(indexed, routes=dict(routes, **edit)), confirmed)
    print("Checked added and removed routes, shells, cycle closure, changed dynamic targets and unattributed changes")
