import argparse
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import tempfile
from time import perf_counter

from web_gate import BASELINE, HERE, ROOT


ORIGINAL = "7a3cf79aa607462cf73782ca5bc2a707d70b080a"
CANDIDATE = "c67459fc59bb23edbadb230d3e4129dc9e45e2db"
SNAPSHOTS = ["103bebbc037f81f49d62f1b859facd794b4eda4d139b05c432f6fc45bd38f35b", BASELINE]
ENTRY = "app/[locale]/(site)/page.js"
PIN = ["53422dac4d13bcdda34c111186ef2efe1cd91696e4d22575562b055621586c9e",
       "45741cbc2b67500078a0b7b5cd968ab2a491ba8b994fd3cffb840e8da2fea38d"]


def digest(raw):
    return hashlib.sha256(raw).hexdigest()


def git(*args):
    return subprocess.check_output(["git", "--no-replace-objects", *args], cwd=ROOT, timeout=30)


def write(path, text):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text)


def stage(report, index, ref, root):
    tree = report["routes"]["trees"][index]
    names = set(tree["entries"][ENTRY]["modules"])
    sources = {}
    for name in git("ls-tree", "-r", "--name-only", "-z", ref + ":apps/web").decode().split("\0"):
        source = Path(name)
        if source.suffix in (".ts", ".tsx") and str(source.with_suffix(".js")) in names:
            sources[name] = "apps/web/" + name
    if len(sources) != len(names):
        raise RuntimeError("Home route has missing or ambiguous TypeScript inputs")
    sources["i18n.ts"] = "packages/i18n/src/index.ts"
    for name, file in sources.items():
        write(root / "source" / name, git("cat-file", "blob", ref + ":" + file).decode())
    write(root / "config.json", json.dumps({"files": ["source/" + n for n in sources],
                                            "compilerOptions": report["compiler"]["options"]}))
    subprocess.run(["pnpm", "exec", "tsc", "-p", root / "config.json"], cwd=ROOT, check=True, stdout=subprocess.PIPE, timeout=60)
    outputs = {n: (root / "out" / n).read_bytes() for n in sorted(names | {"i18n.js"})}
    hashes = {n: digest(raw) for n, raw in outputs.items()}
    identity = digest(json.dumps(hashes, sort_keys=True).encode())
    if identity != PIN[index]:
        raise RuntimeError(("Unexpected replay code", index, identity))
    for change in report["changes"]:
        name = change["runtime_path"]
        if name in names and hashes[name] != change["emitted_sha256"][index]:
            raise RuntimeError(("Mismatched emitted module", name))
    package = root / "node_modules/@workspace/i18n"
    write(package / "package.json", '{"type":"module","exports":"./index.js"}')
    (package / "index.js").write_bytes(outputs.pop("i18n.js"))
    for name, raw in outputs.items():
        write(root / name[:-3], raw.decode())
    return hashes


def adapters(folder):
    write(folder / "package.json", '{"type":"module"}')
    modules = folder / "node_modules"
    modules.mkdir()
    for name, directory in [("react", "apps/web"), ("react-dom", "apps/web"), ("next", "apps/web"), ("jsdom", ".")]:
        (modules / ("actual-next" if name == "next" else name)).symlink_to(
            (ROOT / directory / "node_modules" / name).resolve())
    packages = {
        "next": {
            "root-params": "export function locale(){return globalThis.locale}",
            "navigation": """export function useRouter(){return globalThis.router}
                export function useParams(){return {locale:globalThis.locale}}
                export function notFound(){throw Error('missing')}""",
            "link": 'export {default} from "actual-next/link.js"',
            "headers": "export function cookies(){return globalThis.jar()}",
        },
        "@workspace/ui": {
            "components/skeleton": "export function Skeleton(){return null}",
            "components/text": """import {createElement as h} from "react"
                export function Text({as="span",children}){return h(as,null,children)}""",
            "components/select": """import {createElement as h} from "react"
                export function Select({value,open,onValueChange,children}){
                  globalThis.choose=onValueChange
                  return h("section",{"data-value":value,"data-open":open},children)
                }
                export function SelectTrigger({ref}){return h("button",{ref},"picker")}
                export function SelectValue(){return null}
                export function SelectContent({children}){return children}
                export function SelectItem({children}){return children}""",
        },
        "@workspace/icons": {f"{name}-icon": f"export function {name.title().replace('-', '')}Icon(){{return null}}"
                             for name in ("email", "instagram", "x", "chevron-down")},
    }
    for package, files in packages.items():
        exports = {"./" + name: "./" + name + ".js" for name in files}
        write(modules / package / "package.json", json.dumps({"type": "module", "exports": exports}))
        for name, text in files.items():
            write(modules / package / (name + ".js"), text)


def replay(report, folder):
    adapters(folder)
    hashes = [stage(report, i, ref, folder / str(i)) for i, ref in enumerate((ORIGINAL, CANDIDATE))]
    shutil.copyfile(HERE / "home.mjs.fixture", folder / "home.mjs")
    cmd = ["/usr/bin/prlimit", "--cpu=45", "--as=8589934592", "--nofile=128", "--", shutil.which("node"),
           "--max-old-space-size=384", "--permission", "--allow-fs-read=" + str(folder),
           "--allow-fs-read=" + str(ROOT / "node_modules"), "home.mjs"]
    raw = subprocess.check_output(cmd, cwd=folder, env={"NODE_ENV": "development", "TZ": "UTC"}, timeout=75)
    return {"emitted": hashes, "observations": json.loads(raw)}


def run(output):
    started = perf_counter()
    proc = subprocess.run([ROOT / "target/release/parity", "emission", "--runtime", "--routes",
                           "--against", ORIGINAL, "--root", "apps/web"], cwd=ROOT,
                          capture_output=True, timeout=300)
    indexed = perf_counter()
    report = json.loads(proc.stdout)
    if output:
        (output / "runtime.json").write_bytes(proc.stdout)
    if (proc.returncode != 2 or report["status"] != "UNSUPPORTED" or report["snapshot_sha256"] != SNAPSHOTS
            or report["origin"]["commit"] != ORIGINAL):
        raise RuntimeError("Requires the pinned historical pair and a completed runtime scan")
    row, = (r for r in report["routes"]["by_entry"] if r["path"] == ENTRY)
    with tempfile.TemporaryDirectory() as temp:
        result = replay(report, Path(temp))
    return {
        "schema_version": "parity.home-replay.v1",
        "status": "NOT_EQUIVALENT",
        "application_status": report["status"],
        "scope": "Distinguishing observations for the pinned hydrated locale selector and mounted error boundary.",
        "observables": ["document language", "locale cookie", "router pushes", "window error events", "console errors"],
        "assumptions": [
            "React DOM development mode with jsdom, fixed URL, locale parameters and UI adapters.",
            "Select delivers the listed choices. Both writes may be pending and finish in reverse order.",
            "Immediate router capture and deferred cookie or server cookie jar. No Next transport or browser scheduling guarantee."
        ],
        "rendering_status": "TESTED_ONLY",
        "commits": [ORIGINAL, CANDIDATE],
        "snapshot_sha256": SNAPSHOTS,
        "runtime_sha256": digest(proc.stdout),
        "entry": row,
        "timings_s": {"runtime": indexed - started, "replay_including_compile": perf_counter() - indexed},
        **result,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Replay pinned home route observations. Exit 1 for witnessed differences.")
    parser.add_argument("--output", type=Path, help="Create a fresh directory with runtime and replay reports")
    args = parser.parse_args()
    if args.output:
        args.output.mkdir(parents=True)
    try:
        summary = run(args.output)
    except (OSError, ValueError, KeyError, RuntimeError, subprocess.SubprocessError) as error:
        print(json.dumps({"schema_version": "parity.home-replay.v1", "status": "INCONCLUSIVE",
                          "diagnostic": str(error)}))
        raise SystemExit(2) from error
    text = json.dumps(summary, indent=2)
    if args.output:
        (args.output / "home.json").write_text(text + "\n")
    print(text)
    raise SystemExit(1)
