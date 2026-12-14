from copy import deepcopy
import json
from pathlib import Path
import subprocess
import tempfile

from browser_cases import reject
from home_gate import HERE, ROOT, digest, write
from home_rewrite import MODEL, prove, replacement
from home_witness import ERROR, SELECT, check_runs, probe
from loader_witness import execute, validate


def check_registration():
    sync = 'import {lazy} from "react"; export const X = lazy(function load(){throw Error()})'
    asynchronous = sync.replace("function load", "async function load")
    pair = {"path": "component.js", "sources": [sync, asynchronous]}
    same = {"path": "same.js", "sources": [sync, sync]}
    row, unchanged = execute([pair, same])
    match = {"sites": [{"kind": "then"}, {"kind": "await"}],
             "emitted_sha256": [digest(source.encode()) for source in pair["sources"]]}
    sites = {pair["path"]: [match]}
    validate(sites, [row])
    if unchanged["runs"] != [["constructed"], ["constructed"]]:
        raise RuntimeError("Inconsistent registration control")
    for edit in ([], [row, row], [dict(row, path=same["path"])],
                 [dict(row, emitted_sha256=match["emitted_sha256"][::-1])],
                 [dict(row, runs=unchanged["runs"])], [dict(row, runs=row["runs"][::-1])]):
        reject(validate, sites, edit)
    reject(execute, [pair] * 33)
    reject(execute, [dict(pair, sources=[sync, asynchronous + "\0"])])


def check_mounts(folder):
    peers = """
const peers = require("node:module").createRequire(require.resolve("@testing-library/react"));
console.log(JSON.stringify(["react", "react-dom"].map(name => peers.resolve(name + "/package.json"))));
"""
    libraries = json.loads(subprocess.check_output(["node", "-e", peers], cwd=ROOT, timeout=10))
    modules = folder / "node_modules"
    modules.mkdir()
    for name, manifest in zip(("react", "react-dom"), libraries, strict=True):
        (modules / name).symlink_to(Path(manifest).parent)
    (modules / "jsdom").symlink_to((ROOT / "node_modules/jsdom").resolve())
    (folder / "package.json").write_text('{"type":"module"}')
    (folder / "probe.mjs").write_bytes((HERE / "home-witness.mjs.fixture").read_bytes())
    error = """
import {createElement as h, useEffect} from "react";
export function ToolError({error, retry}) {
  useEffect(() => { REPORT(error) }, [error])
  return h("div", {role:"alert"}, "Reference: " + error.digest, h("button", {onClick: retry}, "Try again"))
}
"""
    select = """
export function LanguageSelect(){
  globalThis.choose = async lang => {
    if (lang !== "es") return
    WRITE
    document.documentElement.lang = lang
    router.push("/es?from=test#intro")
  }
  return null
}
"""
    for name, sources in (
            (ERROR, [error.replace("REPORT", fn) for fn in ("console.error", "globalThis.reportError")]),
            (SELECT, [select.replace("WRITE", statement) for statement in (
                'document.cookie="locale=es; path=/"',
                'await cookieStore.set({name:"locale",value:lang,path:"/",sameSite:"lax"})')])):
        hashes = [digest(source.encode()) for source in sources]
        for i, source in enumerate(sources):
            write(folder / str(i) / name.removesuffix(".js"), source)
        runs = probe(folder, name, hashes)
        reject(probe, folder, name, hashes[::-1])
        reject(check_runs, name, runs[:1])
        for side, variant in ((0, 0), (0, 1), (1, 0), (1, 1)):
            altered = deepcopy(runs)
            altered[side][variant]["events"].pop()
            reject(check_runs, name, altered)


def check_home_hosts():
    check_registration()
    with tempfile.TemporaryDirectory() as tmp:
        check_mounts(Path(tmp))
    model = MODEL.read_bytes()
    prove(model)
    reject(prove, model + b"\n#eval 1")
    reject(replacement, b'typeof value === "string" && value.length > 0')
    print("Checked independent home mounts, stale inputs, React lazy registration controls and UTF-16 hasText theorem")
