from hashlib import sha256
import json
from pathlib import Path
import shutil
import subprocess


HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
ROUTE = "app/csp-report/route.js"
CLIENT = "lib/client-identifier.js"
PINS = (
    ("20f48ff2d8188031436f3928896f3c309013daaf1acca1b469121513ae055616",
     "d67a706e18b5f1602a23b5b8796ffc3ad69a4021cf402f9850e4301005ddd9ce"),
    ("6b031ab4665448ba959504d80c4d54c5ff151ebf8e32a33c733f2752126c03ed",
     "e75947c704a00339804f3cbd68e6e85bc5c027b3105fbbd6a5436b3967ced020"),
)


def digest(raw):
    return sha256(raw).hexdigest()


def pin(hashes):
    return digest(json.dumps(hashes, sort_keys=True).encode())


def compile_pinned(root, compiler, sources, pins):
    if pin({name: digest(raw) for name, raw in sources.items()}) != pins[0]:
        raise ValueError("Unexpected route source")
    files = []
    for name, raw in sources.items():
        files.append("source/" + name.removesuffix(".js") + ".ts")
        path = root / files[-1]
        path.parent.mkdir(exist_ok=True, parents=True)
        path.write_bytes(raw)
    (root / "tsconfig.json").write_text(json.dumps({"files": files, "compilerOptions": compiler["options"]}))
    subprocess.run(["pnpm", "exec", "tsc", "-p", root / "tsconfig.json"],
                   check=True, cwd=ROOT, timeout=60, stdout=subprocess.PIPE)
    modules = {name: root / "out" / name for name in sources}
    if pin({name: digest(path.read_bytes()) for name, path in modules.items()}) != pins[1]:
        raise ValueError("Unexpected replay bytes")
    return modules


def launch(folder, modules, schedule, harness, copies):
    folder.mkdir(parents=True)
    (folder / "package.json").write_text('{"type":"module"}')
    for package, exports, code in [
        ("server-only", '"./index.js"', ""),
        ("next", '{"./headers":"./index.js"}', 'export function headers(){throw Error("Ambient headers unavailable")}'),
    ]:
        directory = folder / "node_modules" / package
        directory.mkdir(parents=True)
        (directory / "package.json").write_text('{"type":"module","exports":' + exports + '}')
        (directory / "index.js").write_text(code)
    for index in range(copies):
        for name, path in modules.items():
            dest = folder / str(index) / name.removesuffix(".js")
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.hardlink_to(path)
    (folder / "requests.json").write_text(json.dumps(schedule))
    (folder / "run.mjs").write_bytes(harness)
    proc = subprocess.run(["/usr/bin/prlimit", "--cpu=40", "--as=8589934592", "--nofile=128", "--",
                           shutil.which("node"), "--permission", "--allow-fs-read=" + str(folder),
                           "--max-old-space-size=384", "run.mjs"],
                          cwd=folder, env={"TZ": "UTC", "NODE_ENV": "production"},
                          capture_output=True, timeout=60)
    if proc.returncode:
        raise ValueError("Route execution failed " + proc.stderr[-700:].decode(errors="replace"))
    return proc
