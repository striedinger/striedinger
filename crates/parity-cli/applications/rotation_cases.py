from copy import deepcopy
import json
import subprocess

from browser_cases import reject
from browser_rotation import PATH, PINS, schedule
from home_gate import CANDIDATE, ORIGINAL, digest
from rotation_gate import PROOF, compare


SOURCE = """export function rotate(text) {
    return text.replaceAll(/[a-z]/gi, function shift(letter) {
        const base = letter <= "Z" ? 65 : 97;
        return String.fromCodePoint((((letter.codePointAt(0) ?? base) - base + 13) % 26) + base);
    });
}"""
CALLER = """import {rotate} from './letters.mjs';
import {wrap} from './result.mjs';
export function convert(x, scheme) {
    switch (scheme) {
        case "none": return wrap(x);
        case "rotate": return wrap(rotate(x));
        default: throw 0;
    }
}"""


def check_schedules(witness):
    samples = []
    for i, sha in enumerate([*PINS, "repair"]):
        info = {"revision": ORIGINAL if i == 0 else CANDIDATE, "source_listing_sha256": "listing",
                "provider_sha256": sha}
        steps = []
        outputs = ["n", "i", "Cnevgl 123", "ninm😀", "🐚😇", "2KſK😀"] if i == 1 else [
            "ſ", "K", "Cnevgl 123", "nKſm😀", "🐚😇", "2KſK😀"]
        for j, (mode, text) in enumerate(schedule("ſ")):
            after_swap = {0: "a", 1: "v", 3: "avaz😀"}.get(j, text) if i == 1 else text
            steps.extend([{"action": "fill", "scheme": mode, "input": text, "output": outputs[j]},
                          {"action": "Swap", "scheme": mode, "input": outputs[j], "output": after_swap}])
        samples.append((info, {"chromium": "test", "path": PATH, "steps": steps}))
    if compare(samples, witness, "repair")["status"] != "NOT_EQUIVALENT":
        raise RuntimeError("Missing browser verdict")
    reject(compare, samples, witness, "stale")
    for i, key in ((0, "path"), (1, "chromium"), (2, "steps")):
        changed = deepcopy(samples)
        changed[i][1][key] = [] if key == "steps" else "other"
        reject(compare, changed, witness, "repair")
    for i, step, key in ((0, 1, "input"), (1, 0, "output"), (1, 7, "output"), (2, -1, "output")):
        changed = deepcopy(samples)
        changed[i][1]["steps"][step][key] = "stale"
        reject(compare, changed, witness, "repair")


def check_rotation(cli, folder, validator):
    roots = [folder / ("rotation-" + side) for side in ("old", "new")]
    for directory in roots:
        directory.mkdir()
        (directory / "caller.mts").write_text(CALLER)
        (directory / "result.mts").write_text("export function wrap(value){return {ok:true,value}}")
    (roots[0] / "letters.mts").write_text(SOURCE)
    wrong = SOURCE.replace("/gi,", "/giu,")
    fixed = SOURCE.replace("/[a-z]/gi,", "/[A-Za-z]/gu,")
    flags = ["--assume-string-intrinsics"]

    def check(source, options, code):
        (roots[1] / "letters.mts").write_text(source)
        proc = subprocess.run([cli, "emission", "--runtime", *options, *roots], capture_output=True, timeout=60)
        result = json.loads(proc.stdout)
        validator.validate(result)
        if (proc.returncode != code or result["status"] != ("PROVEN_EQUIVALENT", "NOT_EQUIVALENT", "UNSUPPORTED")[code]
                or result["coverage"]["changed"] != 1 or result["coverage"]["unresolved"] != int(code == 2)):
            raise RuntimeError("Unexpected rotation coverage")
        return result

    report = check(wrong, [], 1)
    file, = report["string_probes"]["files"]
    entry, = file["entries"]
    witness, = entry["counterexamples"]
    consumer, = report["string_consumers"]["files"]
    use, = consumer["uses"]
    op = use["pair"]["context"]["operation"]
    if (entry["status"] != "NOT_EQUIVALENT" or entry["name"] != "rotate"
            or witness["inputs"] != [{"kind": "string", "payload": "ſ"}]
            or witness["original"] != witness["inputs"][0] or witness["candidate"] != {"kind": "string", "payload": "n"}
            or op != {"case": "rotate", "kind": "switch_argument", "request": "./result.mjs", "wrapper": "wrap"}
            or use["observations"] != [{"scenario": "argument", "values": ["ſ", "n"], "different": True}]):
        raise RuntimeError("Lost a replacement witness or switch projection")
    check_schedules(witness)
    dispatch = check(fixed, [], 1)
    row, = dispatch["changes"]
    if (row["method"] != "dispatch_replay" or row["replay"]["export"] != "rotate"
            or row["replay"]["methods"] != ["replaceAll"]
            or [site["unicode"] for site in row["replay"]["sites"]] != [False, True]):
        raise RuntimeError("Missing caller distinction without the primitive string assumption")
    proof = check(fixed, flags, 0)
    site, = proof["changes"][0]["regexp_sites"]
    if site["ascii_letters"]["sha256"] != digest(PROOF.read_bytes()) or site["ascii_letters"]["checked_during_emission"]:
        raise RuntimeError("Missing abstract scan link")
    for key, value in (("sha256", "0" * 64), ("checked_during_emission", True)):
        bad = deepcopy(proof)
        bad["changes"][0]["regexp_sites"][0]["ascii_letters"][key] = value
        if validator.is_valid(bad):
            raise RuntimeError("Admitted a stale proof or inflated checking claim")
    mutation = check(fixed.replace("+ 13", "+ 14"), flags, 2)
    if mutation["string_probes"]["status"] != "NOT_EQUIVALENT":
        raise RuntimeError("Missed a callback mutation")
    for change in (wrong.replace("function shift(letter)", "function shift(String)"),
                   wrong.replace("function shift(letter)", "async function shift(letter)"),
                   wrong.replace("return String.", "touch();return String."),
                   wrong.replace("letter.codePointAt(0)", "text.codePointAt(0)")):
        unsupported = check(change, flags, 2)
        if unsupported.get("string_probes", {}).get("different_exports"):
            raise RuntimeError("Replayed a path through an unsupported mapper")
    replay(SOURCE, wrong, fixed)
    print("Checked rotation discovery, switch arguments, ASCII repair, stale evidence and callback mutations")


def replay(original, wrong, fixed):
    script = "\n".join(source.replace("export function rotate", "function " + name)
                       for name, source in zip(("original", "wrong", "fixed"), (original, wrong, fixed), strict=True))
    script += r"""
if (original("ſ") !== "ſ" || wrong("ſ") !== "n" || wrong("K") !== "i") throw Error("case folding");
const values = ["", "a", "ſ", "K", "K", "ſK", "😀", "\ud800", "\udfff", "z!", "\n"];
for (const x of values) for (const y of values) for (const z of values) {
    const text = x+y+z;
    if (original(text) !== fixed(text) || fixed(fixed(text)) !== text) throw Error("rotation");
    for (const stop of [0,1,2]) {
        function observe(pattern) {
            const trace = [];
            try {
                const output = text.replaceAll(pattern, (letter, index, input) => {
                    trace.push([letter,index,input]);
                    if(trace.length===stop) throw 42;
                    return "😀";
                });
                return [trace,output];
            } catch (e) {if (e!==42) throw e; return [trace,"abrupt"];}
        }
        if (JSON.stringify(observe(/[a-z]/gi)) !== JSON.stringify(observe(/[A-Za-z]/gu))) throw Error("trace");
    }
}
"""
    for engine in (["node", "--permission", "-"], ["bun", "-"]):
        subprocess.run(engine, input=script.encode(), check=True, timeout=15)
