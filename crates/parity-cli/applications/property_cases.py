from collections import Counter
from itertools import product
from copy import deepcopy
import hashlib
import json
from pathlib import Path
import subprocess

from jsonschema import ValidationError

from pr_gate import verify_results


HERE = Path(__file__).resolve().parent
PROOF = HERE.parents[1] / "parity-core/proofs/CaptureProjection.lean"
PIN = "5d13cffeeb725123d2b2e65ad89ea7a06fc3d45110590b70124ce023e0188a2e"
CHANGES = {
    "named": ("read(/^(?<word>s)$/i.exec(x))", "read(/^(?<word>s)$/iu.exec(x))"),
    "coalescing": ("x ?? 'fallback'", "x || 'fallback'"),
    "captured": ("/(a)?/.exec(x)?.[1]", "/(a?)/.exec(x)?.[1]"),
    "empty": ("/()/.exec(x)?.[1] ?? effect()", "/()/.exec(x)?.[1] || 'fallback'"),
    "index": ("/s/i.exec(x)?.index === 0", "/s/iu.exec(x)?.index === 0"),
    "selected": ("/^.$/.exec(x) !== null ? 'yes' : 'no'", "/^.$/u.exec(x) !== null ? 'yes' : 'no'"),
    "frozen": ("x?.['__proto__'] ?? 'fallback'", "x?.__proto__ || 'fallback'"),
    "field": ("x?.name ?? 'fallback'", "x?.name || 'fallback'"),
    "nested": ("null?.x.y ?? 'left'", "null?.x.y ?? 'right'"),
}
BLOCKED = {
    "grouped": ("(null?.x).y ?? 'left'", "null?.x.y ?? 'right'"),
    "inherited": ("/()/.exec(x)?.[2] ?? 'left'", "'right'"),
    "dynamic": ("/()/.exec(x)?.[effect()]", "'right'"),
    "effect": ("null?.x ?? effect()", "'right'"),
    "masked": ("/(a)?/.exec(x)?.[1] ?? ''", "/(a?)/.exec(x)?.[1] ?? ''"),
    "surrogate": ("x === '😀' ? /(.)/.exec(x)?.[1] : undefined", "undefined"),
}
DRIVER = """
const decode = input => input.kind === "string" ? input.payload :
    Object.freeze(Object.assign(Object.create(null),input.payload));
const encode = value => value === undefined ? {kind:"undefined"} : {kind:typeof value,payload:value};
const data = JSON.parse(await new Response(process.stdin).text());
const results = data.map(({name,input}) => encode(checks[name](decode(input))));
let reads=0;
const inherits=Object.create(Array.prototype,{1:{get(){reads++;return "inherited"}}});
const present=Object.setPrototypeOf(/(a)?/.exec(""),inherits);
const absent=Object.setPrototypeOf(/a?/.exec(""),inherits);
if ((present?.[1] ?? "fallback")!=="fallback" || reads!==0 ||
    (absent?.[1] ?? "fallback")!=="inherited" || reads!==1) throw Error();
let threw=false;
try { (null?.x).y } catch(e) { threw=e instanceof TypeError }
if (!threw || null?.x.y !== undefined) throw Error();
console.log(JSON.stringify(results));
"""


def proof(source):
    if hashlib.sha256(source).hexdigest() != PIN:
        raise ValueError("Changed capture projection proof")
    result = subprocess.run(["lean", "-M2048", "-T200000", "--stdin"], input=source,
                            capture_output=True, timeout=20, check=True)
    expected = [f"'Parity.CaptureProjection.{key}' does not depend on any axioms"
                for key in ("checked", "own", "missing", "coalesced")]
    if result.stderr or result.stdout.decode().splitlines() != expected:
        raise RuntimeError("Unaudited capture projection dependencies")


def module(cases, side):
    parts = ["function read(m){return m?.groups.word ?? 'missing'}"]
    for name, expressions in sorted(cases.items()):
        parts.append(f"export function {name}(x){{return {expressions[side]}}}")
    return "\n".join(parts)


def check_properties(cli, folder):
    proof(PROOF.read_bytes())
    roots = [folder / "properties" / str(side) for side in range(2)]
    for side, root in enumerate(roots):
        root.mkdir(parents=True)
        (root / "changes.mjs").write_text(module(CHANGES, side))
        (root / "blocked.mjs").write_text(module(BLOCKED, side))
    proc = subprocess.run([cli, "emission", "--runtime", *roots], capture_output=True, timeout=30)
    report = json.loads(proc.stdout)
    verify_results(report, proc.returncode)
    if (proc.returncode != 2 or report["coverage"]["different"] != 1
            or report["coverage"]["unresolved"] != 1
            or report["string_replay"]["confirmed_exports"] != len(CHANGES)):
        raise RuntimeError(report)
    blocked, confirmed = report["string_probes"]["files"]
    if ({e["name"]: e["status"] for e in blocked["entries"]}
            != {k: "TESTED_ONLY" if k in ("masked", "surrogate") else "UNSUPPORTED" for k in BLOCKED}):
        raise RuntimeError(blocked)
    names = [row["name"] for row in confirmed["entries"]]
    if names != sorted(CHANGES):
        raise RuntimeError(names)
    witnesses = [row["counterexamples"][0] for row in confirmed["entries"]]
    args = [dict(name=k, input=w["inputs"][0]) for k, w in zip(names, witnesses, strict=True)]
    for side, label in enumerate(("original", "candidate")):
        driver = module(CHANGES, side) + "\nconst checks={" + ",".join(names) + "};\n" + DRIVER
        for engine in ("node", "bun"):
            raw = subprocess.check_output([engine, "--input-type=module", "-e", driver],
                                          input=json.dumps(args).encode(), timeout=10)
            if json.loads(raw) != [w[label] for w in witnesses]:
                raise RuntimeError((engine, side))
    for edit in ("name", "input", "original", "digest", "legacy"):
        bad = deepcopy(report)
        row = bad["string_probes"]["files"][1]["entries"][0]
        witness = row["counterexamples"][0]
        if edit == "name":
            row["name"] = "substituted"
        elif edit == "input":
            witness["inputs"][0] = {"kind": "string", "payload": "substituted"}
        elif edit == "original":
            witness["original"] = {"kind": "string", "payload": "substituted"}
        elif edit == "legacy":
            bad["string_replay"]["schema_version"] = "parity.string-replay.v1"
            del bad["string_replay"]["witnesses_sha256"]
        else:
            del bad["string_replay"]["witnesses_sha256"]
        try:
            verify_results(bad, 2)
        except (ValueError, ValidationError):
            continue
        raise RuntimeError(edit)
    print("Checked optional chains, captures, fallbacks, own properties, four Lean theorems and five evidence mutations")
    check_matrix(cli, folder / "matrix")


PATTERNS = [
    ("/(?<v>a)?/", "/(?<v>a?)/"),
    ("/^(?<v>a)$/", "/^(?<v>a*)$/"),
    ("/^(?<v>s)$/i", "/^(?<v>s)$/iu"),
    ("/^(?<v>.)$/", "/^(?<v>.)$/u"),
    ("/(?<v>b)?/", "/(?<v>a)?/"),
]
READS = ["m?.[0]", "m?.[1]", "m[1]", "m?.groups.v", 'm?.groups?.["v"]',
         "(m?.groups).v", "m?.index===0", "m?.length===2"]
EXPRESSIONS = [f"({read}){suffix}" for read, suffix in product(READS, ("", " ?? 'fallback'", " || 'fallback'"))]
OBSERVE = """
const results=[];
function observe(f,x) {
    try {
        const v=f(x);
        return v===undefined ? {kind:"undefined"} : {kind:typeof v,payload:v};
    } catch(error) {
        if (error instanceof TypeError) return {kind:"throw"};
        throw error;
    }
}
"""


def generated(pattern, text):
    guard = json.dumps(text, ensure_ascii=False)
    return "\n".join(f"export function f{i:02}(x){{if(x!=={guard})return null;const m={pattern}.exec(x);return {expr}}}"
                     for i, expr in enumerate(EXPRESSIONS))


def observe(cases):
    blocks = [OBSERVE]
    for pair, text in cases:
        calls = ",".join(f"observe(f{i:02},{json.dumps(text)})" for i in range(len(EXPRESSIONS)))
        for pattern in pair:
            source = generated(pattern, text).replace("export ", "")
            blocks.append("{" + source + "\nresults.push([" + calls + "]);}")
    blocks.append("console.log(JSON.stringify(results));")
    driver = "\n".join(blocks).encode()
    runs = [json.loads(subprocess.check_output(command, input=driver, timeout=15))
            for command in (["node", "-"], ["bun", "run", "-"])]
    if runs[0] != runs[1] or len(runs[0]) != len(cases) * 2:
        raise RuntimeError("Engine disagreement on optional property reads")
    return runs[0]


def check_matrix(cli, folder):
    cases = list(product(PATTERNS, ("", "a", "😀", "ſ")))
    expected = observe(cases)
    counts = Counter()
    for start in range(0, len(cases), 2):
        roots = [folder / str(start) / str(i) for i in range(2)]
        for side, root in enumerate(roots):
            root.mkdir(parents=True)
            for offset, (pair, text) in enumerate(cases[start:start + 2]):
                (root / f"m{offset}.mjs").write_text(generated(pair[side], text))
        proc = subprocess.run([cli, "emission", "--runtime", *roots], capture_output=True, timeout=30)
        report = json.loads(proc.stdout)
        verify_results(report, proc.returncode)
        for offset, file in enumerate(report["string_probes"]["files"]):
            n = start + offset
            original, candidate = expected[2*n:2*n+2]
            for i, (entry, left, right) in enumerate(zip(file["entries"], original, candidate, strict=True)):
                if entry["name"] != f"f{i:02}":
                    raise RuntimeError(entry)
                if "throw" in (left["kind"], right["kind"]):
                    counts["abrupt"] += 1
                    if not entry["skipped"] or entry["counterexamples"]:
                        raise RuntimeError((n, entry))
                elif left == right:
                    counts["same"] += 1
                    if entry["status"] != "TESTED_ONLY" or entry["counterexamples"]:
                        raise RuntimeError((n, entry))
                else:
                    counts["different"] += 1
                    witness = dict(inputs=[dict(kind="string", payload=cases[n][1])], original=left, candidate=right)
                    if entry["counterexamples"] != [witness] or report["changes"][offset]["method"] != "string_replay":
                        raise RuntimeError((n, entry, witness))
    if counts != {"abrupt": 54, "same": 328, "different": 98}:
        raise RuntimeError(counts)
    print("Checked 480 caller pairs on Node and Bun with 98 replayed differences and 54 skipped abrupt paths")
