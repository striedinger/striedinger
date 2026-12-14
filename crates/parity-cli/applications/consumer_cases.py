from copy import deepcopy
import hashlib
import json
from pathlib import Path
import subprocess


PROVIDER = r'''const imageExtensions = /\.(?:png|jpe?g|webp|gif|bmp|avif|svg|ico|tiff?)$/i;
export function isImageFile(file) {
    return file.type.startsWith("image/") || imageExtensions.test(file.name);
}
export function normalizeLink(url: string) {
    const trimmed = url.trim();
    if (!trimmed || /^[a-z][a-z\d+.-]*:/i.test(trimmed)) return trimmed;
    return `https://${trimmed}`;
}
export function classifyCell(text: string) {
    if (/^(?:true|false)$/i.test(text.trim())) return "boolean";
    return "string";
}
export function inferCellValue(text: string) {
    if (/^false$/i.test(text.trim())) return false;
    return text;
}
'''

CALLER = '''import {isImageFile, classifyCell, inferCellValue, normalizeLink as normalize} from "./provider.mjs";
export const marker = "😀";
export function buildQrPayload(type,fields) {
    switch(type){
        case "url": {
            const link=normalize(fields.url);
            return link ? {status:"ready",payload:link} : {status:"empty"};
        }
        default:throw Error();
    }
}
export function readCell(request,cell) {
    return request.inferTypes ? inferCellValue(cell) : cell;
}
export function isDate(cell) {
    return classifyCell(cell) === "date";
}
export function add(files) {
    return files.filter(isImageFile);
}
export function buildChartData(labels) {
    return labels.map(classifyCell);
}
export function profileColumn(value) {
    const kinds=[];
    if(value) {
        const kind=classifyCell(value);
        kinds.push(kind);
    }
    return kinds[0];
}
'''


def compile_consumers(folder, emission):
    roots = [folder / "consumers" / side / "source" for side in ("original", "candidate")]
    for side, path in enumerate(roots):
        path.mkdir(parents=True)
        provider = PROVIDER.replace("/i.", "/iu.").replace("/i;", "/iu;") if side else PROVIDER
        caller = CALLER
        if side:
            caller = caller.replace("filter(isImageFile)", "filter(function take(x){return isImageFile(x)})")
            caller = caller.replace("map(classifyCell)", "map(function kind(x){return classifyCell(x)})")
        (path / "provider.mts").write_text(provider)
        (path / "caller.mts").write_text(caller)
        config = path.parent / "config.json"
        config.write_text(json.dumps({"files": ["source/provider.mts", "source/caller.mts"],
                                      "compilerOptions": emission["properties"]["compiler"]["const"]["options"]}))
        subprocess.run(["pnpm", "exec", "tsc", "--project", config], check=True, timeout=60)
    return roots


def check_consumers(cli, folder, validator, emission):
    roots = compile_consumers(folder, emission)
    proc = subprocess.run([cli, "emission", "--runtime", *roots], capture_output=True, timeout=60)
    report = json.loads(proc.stdout)
    validator.validate(report)
    evidence = report["string_consumers"]
    caller, = evidence["files"]
    if (proc.returncode != 2 or report["status"] != "UNSUPPORTED" or report["coverage"]["unresolved"] != 1
            or report["coverage"]["different"] != 1 or report["string_replay"]["confirmed_exports"] != 4
            or evidence["skipped"] or evidence["truncated"] or len(caller["uses"]) != 6):
        raise RuntimeError(report)
    observations = {}
    for use in caller["uses"]:
        pair = use["pair"]
        provider = report["string_probes"]["files"][use["file"]]
        export = provider["entries"][use["entry"]]
        if provider["runtime_path"] != pair["provider"] or export["name"] != pair["export"]:
            raise RuntimeError("Stale export link")
        witness, = export["counterexamples"]
        context = pair["context"]
        observations[context["owner"]] = [witness["inputs"][0]["payload"], use["observations"]]
        for row in use["observations"]:
            if row["different"] != (row["values"][0] != row["values"][1]):
                raise RuntimeError(row)
        for side, site in enumerate(pair["sites"]):
            data = (roots[side].parent / "out/caller.mjs").read_bytes()
            if hashlib.sha256(data).hexdigest() != caller["comparison_sha256"][side]:
                raise RuntimeError("Stale caller digest")
            reference = data[slice(*site["reference"])]
            if (not data[site["binding"]:].startswith(reference)
                    or reference not in data[slice(*site["expression"])]
                    or site["forwarded"] != bool(side and context["operation"]["kind"] in {"filter", "map"})):
                raise RuntimeError(site)
    if sum(row["different"] for _, rows in observations.values() for row in rows) != 5:
        raise RuntimeError(observations)
    for mutation in ("scenario", "site", "provider", "status", "digest"):
        edit = deepcopy(report)
        section = edit["string_consumers"]
        first = section["files"][0]["uses"][0]
        if mutation == "scenario":
            first["observations"][0]["scenario"] = "enabled"
            first["observations"] = first["observations"][:1]
        if mutation == "site":
            first["pair"]["sites"].pop()
        if mutation == "provider":
            del edit["string_probes"]
        if mutation == "status":
            section["status"] = "NOT_EQUIVALENT"
        if mutation == "digest":
            section["files"][0]["comparison_sha256"][0] = ""
        if validator.is_valid(edit):
            raise RuntimeError(f"Invalid consumer evidence accepted for {mutation}")
    script = Path(__file__).with_name("consumers.js.fixture").read_text()
    for side, path in enumerate(roots):
        out = path.parent / "out"
        program = f"const side={side},cases={json.dumps(observations)};\n" + script
        for engine in (["node", "--permission", f"--allow-fs-read={out}", "--input-type=module", "-"], ["bun", "-"]):
            subprocess.run(engine, input=program, cwd=out, text=True, timeout=15, check=True)
    print("Checked cross-module string consumers, conditional masking and forwarding on Node and Bun")
