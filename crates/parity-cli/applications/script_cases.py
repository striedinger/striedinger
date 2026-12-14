import hashlib
import json
import os
import subprocess


PAYLOAD = r'JSON.stringify(data).replaceAll("<", "\\u003c")'
HEADER = 'export function Card({表:data}) {return <script type="application/ld+json"'
RAW = HEADER + ' dangerouslySetInnerHTML={{__html:' + PAYLOAD + '}}/>}'
CHILD = HEADER + '>{' + PAYLOAD + '}</script>}'
DRIVER = r"""
const assert = require('node:assert/strict');
const dep = require('node:module').createRequire(require.resolve('@testing-library/react'));
const {Children} = dep('react');
const {jsx} = dep('react/jsx-runtime');
const {renderToStaticMarkup} = dep('react-dom/server');
assert.equal(dep('react-dom/package.json').version, '19.3.1');
const raw = text => jsx('script',{type:'application/ld+json',dangerouslySetInnerHTML:{__html:text}});
const child = text => jsx('script',{type:'application/ld+json',children:text});
const render = (factory, text) => renderToStaticMarkup(factory(text));
const attack = '</ScRiPt><script>alert(1)</script>';
assert.notEqual(render(raw,attack),render(child,attack));
assert.notDeepEqual(raw('x').props,child('x').props);
assert.deepEqual([raw,child].map(f=>Children.count(f('{}').props.children)),[0,1]);
const atoms = ['', '<', '/', '>', 's', 'Script', '</ScRiPt>', '&', '\u0000', '\ud800', '\udfff', '👋', '\\u003c', '表'];
let count = 0;
for (const a of atoms) for (const b of atoms) for (const c of atoms) {
    const data = [a + b + c, { [a]:b, text:attack }];
    const text = JSON.stringify(data).replaceAll('<','\\u003c');
    assert.ok(!text.includes('<'));
    assert.deepEqual(JSON.parse(text), data);
    assert.equal(render(raw,text),render(child,text));
    count++;
}
const inherited = Object.getOwnPropertyDescriptor(String.prototype,Symbol.replace);
assert.equal(inherited, undefined);
try {
    Object.defineProperty(String.prototype,Symbol.replace,{ configurable:true, value:()=>attack });
    assert.equal('<'.replaceAll('<','\\u003c'),'\\u003c');
    assert.equal('<'.replaceAll(Object('<'),'\\u003c'),attack);
} finally {
    delete String.prototype[Symbol.replace];
}
console.log(count);
"""


def check_scripts(cli, folder, validator, emission, proofs):
    roots = [folder / "scripts" / name / "source" for name in ("left", "right")]
    for root, text in zip(roots, (RAW, CHILD)):
        root.mkdir(parents=True)
        (root / "card.tsx").write_text(text)
        config = root.parent / "tsconfig.json"
        config.write_text(json.dumps({"files": ["source/card.tsx"],
                                      "compilerOptions": emission["properties"]["compiler"]["const"]["options"]}))
        subprocess.run(["pnpm", "exec", "tsc", "-p", config], check=True, timeout=60)
    count = subprocess.check_output(["node", "-e", DRIVER], env=dict(os.environ, NODE_ENV="production"), timeout=30)
    if int(count) != 14**3:
        raise RuntimeError(count)
    proof = folder / "script.lean"

    def run(action, status, application="NOT_EQUIVALENT"):
        proc = subprocess.run([cli, "prove-scripts", action, proof, *roots], capture_output=True, timeout=90)
        result = json.loads(proc.stdout)
        proofs.validate(result)
        if (result["status"] != status or proc.returncode != (0 if status == "PROVEN_EQUIVALENT" else 2)
                or result["application_status"] != application):
            raise RuntimeError(result)
        return result

    proc = subprocess.run([cli, "emission", "--runtime", *roots], capture_output=True, timeout=90)
    report = json.loads(proc.stdout)
    validator.validate(report)
    change, = report["changes"]
    if (proc.returncode != 1 or report["status"] != "NOT_EQUIVALENT" or report["coverage"]["different"] != 1
            or report["descriptor_replay"]["confirmed_exports"] != 1 or change["method"] != "descriptor_replay"
            or change["replay"] != {"match": 0, "export": "Card", "inputs": [{"表": {}}],
                                    "original": "raw", "candidate": "children"}):
        raise RuntimeError("Missing distinct returned script descriptors")
    match, = report["script_checks"]["analysis"]["matches"]
    for i, site in enumerate(match["sites"]):
        source = (roots[i].parent / "out/card.js").read_bytes()
        if (site["prop"] != "表" or site["export"] != "Card" or site["channel"] != ("raw", "children")[i]
                or hashlib.sha256(source).hexdigest() != match["emitted_sha256"][i]
                or source[slice(*site["payload"])].decode() != PAYLOAD
                or not source[slice(*site["function"])].startswith(b"function Card")):
            raise RuntimeError(site)
    generated = run("--emit-lean", "PROVEN_EQUIVALENT")
    checked = run("--check-lean", "PROVEN_EQUIVALENT")
    data = proof.read_bytes()
    if (checked["binding"] != generated["binding"] or checked["proof_artifact"]["sha256"] != hashlib.sha256(data).hexdigest()
            or checked["binding"]["script_checks"]["analysis"]["matches"] != [match]):
        raise RuntimeError("Unexpected script proof binding")
    proof.write_bytes(data + b"\n#eval 1\n")
    run("--check-lean", "INCONCLUSIVE")
    proof.write_bytes(data)
    for root in roots:
        (root / "other.ts").write_text("export const fresh = true")
    run("--check-lean", "INCONCLUSIVE")
    (roots[1] / "card.tsx").write_text(CHILD.replace(r"\\u003c", r"\u003c"))
    run("--check-lean", "UNSUPPORTED", "UNSUPPORTED")
    for i in range(9):
        for root, text in zip(roots, (RAW, CHILD)):
            (root / f"card{i}.tsx").write_text(text)
    run("--check-lean", "INCONCLUSIVE", "UNSUPPORTED")
    print("Checked 2744 JSON-LD React DOM renders, escaping, script proof binding and tamper controls")
