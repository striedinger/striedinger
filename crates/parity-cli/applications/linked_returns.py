from copy import deepcopy
import hashlib
import json
from pathlib import Path
import subprocess


PROVIDER = """export function getContext(source){
    const result = source.open("test", {fresh: true});
    if (!result) throw Error();
    return result;
}
export function paint(a,b){
    if(a.width !== b.width) a.width = b.width;
    getContext(a).put(b,0,0);
}"""
CALLER = """import { paint as draw } from "./api.mjs";
export function update(a,b) {
    draw(a,b);
    return "done";
}"""


def check_linked_returns(cli, folder, validator, emission):
    roots = [folder / "linked" / name / "source" for name in ("before", "after")]
    outputs = []
    for i, root in enumerate(roots):
        root.mkdir(parents=True)
        provider = PROVIDER[:-1] + "    return a;\n}" if i else PROVIDER
        (root / "api.mts").write_text(provider)
        (root / "page.mts").write_text(CALLER)
        config = root.parent / "config.json"
        config.write_text(json.dumps({"files": ["source/api.mts", "source/page.mts"],
                                      "compilerOptions": emission["properties"]["compiler"]["const"]["options"]}))
        subprocess.run(["pnpm", "exec", "tsc", "-p", config], check=True, timeout=60)
        outputs.append(root.parent / "out")

    def compare(paths):
        run = subprocess.run([cli, "emission", "--runtime", *paths], capture_output=True, timeout=90)
        report = json.loads(run.stdout)
        validator.validate(report)
        if (run.returncode != 2 or report["status"] != "UNSUPPORTED"
                or report["coverage"].get("discarded_returns") or report["coverage"]["unresolved"] != 1):
            raise RuntimeError(report)
        return report

    for reverse in (False, True):
        report = compare(roots[::-1] if reverse else roots)
        section = report["linked_returns"]
        provider, = section["analysis"]["providers"]
        link, = provider["links"]
        change = provider["change"]
        side = change["return_side"]
        helper, = change["helpers"]
        witness = helper["api_witness"]
        if (side != int(not reverse) or link["export"] != helper["name"] or link["caller"] != "page.mjs"
                or provider["path"] != "api.mjs" or provider["emitted_sha256"] != report["changes"][0]["emitted_sha256"]
                or witness["calls"] != ["open", "put"] or witness["false_guards"] != ["width"]):
            raise RuntimeError(provider)
        for i, output in enumerate(outputs[::-1] if reverse else outputs):
            page = (output / "page.mjs").read_bytes()
            api = (output / "api.mjs").read_bytes()
            binding = link["sides"][i]
            call, = binding["calls"]
            if (hashlib.sha256(page).hexdigest() != link["emitted_sha256"][i]
                    or hashlib.sha256(api).hexdigest() != provider["emitted_sha256"][i]
                    or page[slice(*call)] != b"draw(a, b)"
                    or not page[slice(*binding["import"])].startswith(b"import { paint as draw }")):
                raise RuntimeError(link)
            if not reverse:
                driver = output / "driver.mjs"
                driver.write_bytes(Path(__file__).with_name("linked-returns.js.fixture").read_bytes())
                for engine in ("node", "bun"):
                    subprocess.run([engine, driver, json.dumps([witness, i == side])], check=True, timeout=20)
    for key in ("rule", "scope", "assumptions", "api_witness", "links", "caller", "status", "sides"):
        invalid = deepcopy(report)
        section = invalid["linked_returns"]
        provider, = section["analysis"]["providers"]
        if key == "api_witness":
            provider["change"]["helpers"][0][key]["status"] = "PROVEN_EQUIVALENT"
        elif key == "links":
            del provider[key]
        elif key in ("caller", "status", "sides"):
            del provider["links"][0][key]
        else:
            del section[key]
        if validator.is_valid(invalid):
            raise RuntimeError(f"Invalid linked evidence accepted for {key}")
    for root in roots:
        (root / "page.mts").write_text(CALLER.replace("draw(a,b);", "return draw(a,b);"))
    provider, = compare(roots)["linked_returns"]["analysis"]["providers"]
    if provider["links"] or "api_witness" not in provider["change"]["helpers"][0]:
        raise RuntimeError("A caller that returns the result must invalidate the discard link")
    print("Checked linked call boundaries, consumed returns and public API witnesses on Node and Bun")
