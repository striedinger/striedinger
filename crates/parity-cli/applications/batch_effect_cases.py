from copy import deepcopy
import hashlib
import json
from pathlib import Path
import subprocess

from pr_gate import verify_results

here = Path(__file__).resolve().parent
core = here.parents[1] / "parity-core"

HOOK = """import {useEffect, useState} from "react";
export function useSource(source, ready) {
    const [opened,setOpened] = useState();
    useEffect(function receive(){ setOpened(source) }, [source]);
    const current = opened !== undefined && ready;
    return {document:current ? opened : undefined};
}"""

VIEW = """import {useSource} from "./source.mjs";
import {useState, useEffect} from "react";
import {pages as read} from "./reader.mjs";
export function Viewer({source, ready}) {
    const {document} = useSource(source,ready);
    const [status,update] = useState();
    useEffect(function load(){
        if (!document) return undefined;
        const control = new AbortController();
        async function launch(doc) {
            const pages = await read(doc,function mark(n){update({document:doc,progress:n});},control.signal);
            update({pages});
        }
        launch(document).catch(function handled(){});
        return function cleanup(){control.abort()};
    }, [document]);
    return <output>{status?.progress ?? 0}</output>;
}"""

READER = """import {processBatch,range} from "./helper.mjs";
export async function pages(file,mark,signal) {
    LOOP {
        signal.throwIfAborted();
        mark(page);
        const result=await file.getPage(page);
        usePage(result);
    }
}"""


def check_batch_effects(cli, folder, validator, emission):
    roots = [folder / "batch-effects" / name / "source" for name in ("original", "candidate")]
    provider = (core / "src/frontend/continuations/batch.js.fixture").read_bytes()
    loops = ["for(let page=1;page<=file.numPages;page++)",
             "for await(const page of processBatch(range(1,file.numPages+1)))"]
    for side, path in enumerate(roots):
        path.mkdir(parents=True)
        (path / "source.mts").write_text(HOOK)
        (path / "entry.tsx").write_text(VIEW)
        (path / "reader.mts").write_text(READER.replace("LOOP", loops[side]))
        (path / "helper.mts").write_bytes(provider)
        config = path.parent / "config.json"
        config.write_text(json.dumps({"files": sorted("source/" + p.name for p in path.iterdir()),
                                      "compilerOptions": emission["properties"]["compiler"]["const"]["options"]}))
        subprocess.run(["pnpm", "exec", "tsc", "--project", config], check=True, timeout=60)
    proc = subprocess.run([cli, "emission", "--runtime", *roots], capture_output=True, timeout=60)
    report = json.loads(proc.stdout)
    verify_results(report, proc.returncode)
    section = report["batch_effects"]
    pair, = section["pairs"]
    if (proc.returncode != 1 or report["status"] != "NOT_EQUIVALENT" or not section["replay_matched"]
            or section["skipped"] or section["truncated"] or pair["link"]["effect"] != "load"
            or pair["link"]["batch_index"] != 0 or report["coverage"]["changed"] != 1):
        raise RuntimeError(section)
    script = (here / "batch-effects.js.fixture").read_text()
    resolve = 'console.log(require("node:module").createRequire(require.resolve("@testing-library/react")).resolve("react/package.json"))'
    react = Path(subprocess.check_output(["node", "-e", resolve], text=True, timeout=10).strip()).parent
    for i, path in enumerate(roots):
        out = path.parent / "out"
        site = pair["link"]["sites"][i]
        hook = site["document_hook"]
        view = (out / pair["runtime_path"]).read_bytes()
        document = (out / hook["path"]).read_bytes()
        reader = (out / "reader.mjs").read_bytes()
        if (hashlib.sha256(view).hexdigest() != pair["emitted_sha256"][i]
                or hashlib.sha256(document).hexdigest() != hook["sha256"]
                or document[slice(*hook["state"])] != b"useState()"
                or view[slice(*site["cleanup"])] != b"control.abort()"
                or view[slice(*site["progress"]["update"])] != b"update({ document: doc, progress: n })"
                or reader[slice(*site["page_request"])] != b"file.getPage(page)"):
            raise RuntimeError(site)
        (out / "package.json").write_text('{"type":"module"}')
        (out / "node_modules").mkdir()
        (out / "node_modules/react").symlink_to(react, target_is_directory=True)
        source = "const entry=" + json.dumps((out / "entry.js").as_uri()) + ";\n" + script
        rows = json.loads(subprocess.check_output(["node", "-"], input=source, text=True, timeout=15))
        for schedule in pair["schedules"]:
            scenario = schedule["scenario"]
            expected = schedule[path.parent.name].count("getPage(1)")
            if any(row[scenario] != expected or row["display"] != "1" for row in rows) or len(rows) != 2:
                raise RuntimeError((rows, schedule))
    for key in ("batch_checks", "incorrect_schedule", "missing_link", "false_guarantee"):
        changed = deepcopy(report)
        effects = changed["batch_effects"]
        if key == "batch_checks":
            del changed[key]
        elif key == "incorrect_schedule":
            effects["pairs"][0]["schedules"][1]["candidate"] = ["guard_exit"]
        elif key == "missing_link":
            del effects["pairs"][0]["link"]["sites"][0]["document_hook"]
        else:
            effects["status"] = "PROVEN_EQUIVALENT"
        if validator.is_valid(changed):
            raise RuntimeError(f"Accepted malformed effect evidence: {key}")
    print("Checked batch effect guards, page calls and committed progress against React DOM with and without Strict Mode")
