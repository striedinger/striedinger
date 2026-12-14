import json
import os
from pathlib import Path
import shutil
import subprocess
from time import perf_counter

from home_gate import CANDIDATE, ENTRY, ORIGINAL, ROOT, SNAPSHOTS, digest, git


WORKSPACES = ("apps/web", "packages/i18n", "packages/ui", "packages/icons")
NEXT = ("node", "node_modules/next/dist/bin/next")


def environment(home):
    paths = []
    for command in ("node", "pnpm"):
        executable = shutil.which(command)
        if not executable:
            raise FileNotFoundError(command)
        paths.append(str(Path(executable).parent))
    return {"HOME": str(home), "PATH": os.pathsep.join([*paths, "/usr/bin", "/bin"]),
            "NEXT_TELEMETRY_DISABLED": "1", "NODE_ENV": "production", "TZ": "UTC",
            "CI": "1", "RAYON_NUM_THREADS": "3"}


def inventory(output):
    start = perf_counter()
    proc = subprocess.run([ROOT / "target/release/parity", "emission", "--runtime", "--routes",
                           "--against", ORIGINAL, "--root", "apps/web"], cwd=ROOT,
                          capture_output=True, timeout=300)
    (output / "runtime.json").write_bytes(proc.stdout)
    report = json.loads(proc.stdout)
    if (proc.returncode != 2 or report["status"] != "UNSUPPORTED" or report["snapshot_sha256"] != SNAPSHOTS
            or report["origin"]["commit"] != ORIGINAL):
        raise RuntimeError("Expected the pinned web snapshots and a completed runtime comparison")
    row, = (r for r in report["routes"]["by_entry"] if r["path"] == ENTRY)
    return {"runtime_sha256": digest(proc.stdout), "snapshots": SNAPSHOTS, "entry": row,
            "application_status": report["status"], "coverage": report["coverage"],
            "runtime_seconds": perf_counter() - start}


def stage(root, revision):
    if revision not in (ORIGINAL, CANDIDATE):
        raise ValueError("Only reviewed historical sources can be executed")
    root.mkdir()
    listing = git("ls-tree", "-rz", revision, "--", "tsconfig.base.json", *WORKSPACES)
    with subprocess.Popen(["git", "--no-replace-objects", "cat-file", "--batch"], cwd=ROOT,
                          stdin=subprocess.PIPE, stdout=subprocess.PIPE) as blobs:
        for line in listing.split(b"\0")[:-1]:
            info, name = line.split(b"\t", 1)
            path = Path(name.decode())
            if path.is_absolute() or ".." in path.parts or not info.startswith(b"100"):
                raise ValueError(path)
            oid = info.split()[-1]
            blobs.stdin.write(oid + b"\n")
            blobs.stdin.flush()
            header = blobs.stdout.readline().split()
            if header[:2] != [oid, b"blob"]:
                raise ValueError(path)
            target = root / path
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(blobs.stdout.read(int(header[2])))
            if blobs.stdout.read(1) != b"\n":
                raise ValueError(path)
        blobs.stdin.close()
        if blobs.wait(timeout=30):
            raise RuntimeError("Historical source extraction failed")

    for directory in WORKSPACES:
        modules = Path(directory) / "node_modules"
        for package in (ROOT / modules).iterdir():
            if package.name.startswith("."):
                continue
            target = root / modules / package.name
            target.parent.mkdir(parents=True, exist_ok=True)
            if package.name.startswith("@"):
                target.mkdir()
                for dep in package.iterdir():
                    origin = root / "packages" / dep.name if package.name == "@workspace" else dep.resolve()
                    (target / dep.name).symlink_to(os.path.relpath(origin, target))
            else:
                target.symlink_to(os.path.relpath(package.resolve(), target.parent))
    return digest(listing)


def manifest(web):
    build = web / ".next"
    config = json.loads((build / "required-server-files.json").read_bytes())["config"]
    routes = json.loads((build / "server/app-paths-manifest.json").read_bytes())
    if "/[locale]/(site)/page" not in routes:
        raise RuntimeError("Missing production homepage")
    files = ["BUILD_ID", "server/app-paths-manifest.json", "routes-manifest.json", "prerender-manifest.json"]
    return {"entries": len(routes), "react_compiler": config.get("reactCompiler"),
            "concurrent_router_queue": config["experimental"].get("concurrentRouterQueue"),
            "sha256": {name: digest((build / name).read_bytes()) for name in files}}


def build(root, revision, log, home):
    start = perf_counter()
    source = stage(root, revision)
    web = root / "apps/web"
    compile_web(web, log, home)
    return {"revision": revision, "source_listing_sha256": source, "build_seconds": perf_counter() - start,
            **manifest(web)}


def compile_web(web, log, home):
    env = environment(home)
    env.update({key: os.environ[key] for key in ("HTTPS_PROXY", "HTTP_PROXY", "NO_PROXY", "SSL_CERT_FILE")
                if key in os.environ})
    env["NEXT_TURBOPACK_EXPERIMENTAL_USE_SYSTEM_TLS_CERTS"] = "1"
    with log.open("x") as stream:
        for args in (["node", "scripts/sync-runtime-assets.mts"], [*NEXT, "build"]):
            subprocess.run(args, env=env, cwd=web, stdin=subprocess.DEVNULL,
                           stdout=stream, stderr=subprocess.STDOUT, timeout=900, check=True)


MODEL = ROOT / "crates/parity-core/proofs/Persistence.lean"
MODEL_PIN = "fbad3660ef4a7c6700aa44edd44ed3e747c169cac7634a3a9971d24b05a32893"


def check_model(source):
    if digest(source) != MODEL_PIN:
        raise ValueError("Unexpected persistence model")
    start = perf_counter()
    version = subprocess.check_output(["lean", "--version"], timeout=10).decode().strip()
    if not version.startswith("Lean (version 4.36.0,"):
        raise RuntimeError(version)
    proc = subprocess.run(["lean", "-M2048", "-T200000", "--stdin"], input=source,
                          capture_output=True, timeout=20, check=True)
    audit = proc.stdout.decode().splitlines()
    expected = [f"'Parity.Persistence.{name}' does not depend on any axioms"
                for name in ("invariant", "drained", "immediate", "failure")]
    if proc.stderr or audit != expected:
        raise RuntimeError("Incomplete persistence proof audit")
    return {"model_sha256": MODEL_PIN, "tool": version, "audit": audit,
            "seconds": perf_counter() - start, "scope": "abstract FIFO commit model only"}


HISTORICAL_LOCK = "fe0b2a24d3a5a8ddbb9bf2f4ec030144a7319a25c04e82066127b7967c0c7221"
WITH_QUICKJS = "07aae1aa2341ccbc67c73340c5b2f8f974fdf4f09d48ae9707b8ec7999b41a8b"


def dependencies():
    lock = (ROOT / "pnpm-lock.yaml").read_bytes()
    for ref in (ORIGINAL, CANDIDATE):
        if digest(git("cat-file", "blob", ref + ":pnpm-lock.yaml")) != HISTORICAL_LOCK:
            raise ValueError("Expected the shared pnpm lockfile")
    if digest(lock) not in (HISTORICAL_LOCK, WITH_QUICKJS):
        raise ValueError("Unreviewed dependency changes")
    versions = {}
    for name in ("next", "react", "react-dom"):
        package = ROOT / "apps/web/node_modules" / name / "package.json"
        versions[name] = json.loads(package.read_bytes())["version"]
    versions["node"] = subprocess.check_output(["node", "--version"], timeout=5).decode().strip()
    return {"lock_sha256": digest(lock), "historical_lock_sha256": HISTORICAL_LOCK, **versions}


def project(web, output):
    script = Path(__file__).with_name("prerender.mjs.fixture").read_bytes()
    app = web / ".next/server/app"
    paths = {path.relative_to(app).as_posix() for path in app.rglob("*.html")}
    with output.open("xb") as stream:
        subprocess.run(["node", "--input-type=module", "-", app], cwd=ROOT, input=script,
                       stdout=stream, check=True, timeout=120)
    with output.open() as stream:
        reported = [json.loads(line)["path"] for line in stream]
    if not paths or len(paths) != len(reported) or set(reported) != paths:
        raise ValueError("Incomplete prerender extraction")
    return {"html_files": len(paths), "extractor_sha256": digest(script), "output_sha256": digest(output.read_bytes())}


def compare_pages(before, after):
    counts = {"content": 0, "text": 0, "jsonLd": 0}
    changes = {}
    scripts = 0
    total = 0
    with before.open() as left, after.open() as right:
        for a, b in zip(left, right, strict=True):
            rows = [json.loads(line) for line in (a, b)]
            if rows[0]["path"] != rows[1]["path"]:
                raise ValueError("Prerendered HTML inventory changed")
            for row in rows:
                row["text"] = [v for v in row["content"] if isinstance(v, str)]
            scripts += bool(rows[0]["jsonLd"] or rows[1]["jsonLd"])
            total += 1
            for name in counts:
                x, y = (row[name] for row in rows)
                if x == y:
                    counts[name] += 1
                else:
                    offset = next((i for i, pair in enumerate(zip(x, y)) if pair[0] != pair[1]), min(len(x), len(y)))
                    changes.setdefault(rows[0]["path"], {})[name] = {
                        "index": offset, "first_difference": [items[offset:offset + 1] for items in (x, y)]}
    if not total or not scripts:
        raise ValueError("Missing prerendered HTML or structured data")
    return {"status": "NOT_EQUIVALENT" if changes else "BOUNDED_EQUIVALENT",
            "scope": "paired static HTML projections only", "html_pairs": total,
            "with_json_ld": scripts, "equal": counts, "changes": changes}


MODES = ["native", "fallback", "abort"]


def validate_runs(runs, candidate):
    english = {"lang": "en", "locale_cookies": [], "path": "/?from=test#intro",
               "heading": "Hi there! 👋 I'm Hugo Striedinger"}
    spanish = {"lang": "es", "locale_cookies": ["es"], "path": "/es?from=test#intro",
               "heading": "¡Hola! 👋 Soy Hugo Striedinger"}
    for item, mode in zip(runs, MODES, strict=True):
        server = candidate and mode != "native"
        aborted = server and mode == "abort"
        if (item["mode"] != mode or item["store"] is not (mode == "native") or item["blocked"]
                or item["initial"] != english or item["final"] != (english if aborted else spanish)
                or item["actions"] != (["/?from=test"] if server else [])
                or item["responses"] != ([200] if server and not aborted else [])
                or item["errors"] != ([["TypeError", "Failed to fetch"]] if aborted else [])
                or item["events"] != [["pointerup", "en"], ["click", "en" if candidate else "es"]]):
            raise ValueError(("Unexpected production replay", item))


def classify(pair):
    result = {}
    for runs, candidate in zip(pair, (False, True), strict=True):
        validate_runs(runs, candidate)
    for before, after in zip(*pair, strict=True):
        result[before["mode"]] = {name: "TESTED_ONLY" if before[name] == after[name] else "NOT_EQUIVALENT"
                                  for name in ("events", "actions", "errors", "final")}
    return result
