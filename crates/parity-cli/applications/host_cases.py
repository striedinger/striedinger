import hashlib
import json
import subprocess

from static_render_cases import check_fixture_markup


def check_host_changes(cli, folder, validator, emission):
    roots = [folder / "hosts" / side / "source" for side in ("original", "candidate")]
    for i, path in enumerate(roots):
        path.mkdir(parents=True)
        canvas = '<canvas aria-label={label}>{label}</canvas>' if i else '<canvas role="img" aria-label={label}/>'
        group = '<fieldset aria-label="Settings"/>' if i else '<div role="group" aria-label="Settings"/>'
        (path / "preview.tsx").write_text(
            'export function Preview({show,label}) { return <main>📷{show ? ' + canvas + ' : null}' + group + '</main> }'
        )
        cfg = path.parent / "config.json"
        cfg.write_text(json.dumps(dict(files=["source/preview.tsx"],
                                       compilerOptions=emission["properties"]["compiler"]["const"]["options"])))
        subprocess.run(["pnpm", "exec", "tsc", "--project", cfg], check=True, timeout=30)
    proc = subprocess.run([cli, "emission", "--runtime", *roots], capture_output=True, timeout=60)
    report = json.loads(proc.stdout)
    validator.validate(report)
    check_fixture_markup(report, roots, 1)
    section = report["host_changes"]
    entry, = section["files"]
    image, group = entry["sites"]
    if (proc.returncode != 1 or report["status"] != "NOT_EQUIVALENT" or report["coverage"]["unresolved"] != 0
            or section["truncated"] or section["skipped"] or section["sites"] != 2
            or image["path"] != ["children", {"index": 1}, "consequent"]
            or group["path"] != ["children", {"index": 2}]):
        raise RuntimeError(section)
    driver = """
const peers = require("node:module").createRequire(require.resolve("@testing-library/react"));
const React = peers("react");
const {renderToStaticMarkup} = peers("react-dom/server");
const {queryByRole} = peers("@testing-library/dom");
const {JSDOM} = require("jsdom");
const {jsx:_jsx,jsxs:_jsxs} = peers("react/jsx-runtime");
function describe(el) {
  return {tag:el.localName, role:el.getAttribute("role")};
}
for (const show of [true,false]) {
  const label = "Photo & map";
  const html = renderToStaticMarkup(React.createElement(Preview,{label,show}));
  const dom = new JSDOM(html);
  const main = dom.window.document.querySelector("main");
  const hosts = Array.from(main.children,describe);
  const image = !!queryByRole(main,"img",{name:label});
  const group = !!queryByRole(main,"group",{name:"Settings"});
  console.log(JSON.stringify({hosts,image,group}));
  dom.window.close();
}
"""
    for i, path in enumerate(roots):
        emitted = (path.parent / "out" / "preview.js").read_bytes()
        if hashlib.sha256(emitted).hexdigest() != entry["emitted_sha256"][i]:
            raise RuntimeError(entry)
        hosts = []
        for site in entry["sites"]:
            host = site["hosts"][i]
            tag = host["tag"]
            role = host["role"]
            if (json.loads(emitted[slice(*tag["span"])]) != tag["value"] or
                    role["state"] != ("absent" if i else "literal") or
                    (not i and json.loads(emitted[slice(*role["span"])]) != role["value"])):
                raise RuntimeError(host)
            hosts.append(dict(tag=tag["value"], role=role.get("value")))
        body = emitted[slice(*image["declarations"][i])].decode()
        rows = subprocess.check_output(["node", "-"], input=body + "\n" + driver, text=True, timeout=15)
        if [json.loads(line) for line in rows.splitlines()] != [
            dict(hosts=hosts, image=not i, group=True), dict(hosts=hosts[1:], image=False, group=True)
        ]:
            raise RuntimeError(rows)
    for edit in (dict(section, status="PROVEN_EQUIVALENT"), dict(section, assumptions=[]),
                 dict(section, files=[]), dict(section, files=[dict(entry, sites=[dict(image, hosts=[])])])):
        if validator.is_valid(dict(report, host_changes=edit)):
            raise RuntimeError("Invalid JSX host evidence")
    print("Checked JSX host changes, hidden branches and explicit versus implicit roles with React DOM")


def check_host_proofs(cli, folder, validator):
    roots = [folder / "host-proof" / side for side in ("original", "candidate")]
    for i, path in enumerate(roots):
        path.mkdir(parents=True)
        group = "<fieldset {...props}/>" if i else '<div role="group" {...props}/>'
        image = '<canvas role=""/>' if i else '<canvas role="img"/>'
        card = "<div/>" if i else '<div role="img"/>'
        (path / "page.tsx").write_text(
            'export function Page(props){return <main title="#eval">📷' + group + image + (card * 7) + '</main>}'
        )
    artifact = folder / "hosts.lean"

    def run(option, file, expected):
        proc = subprocess.run([cli, "prove-hosts", option, file, *roots], capture_output=True, timeout=60)
        report = json.loads(proc.stdout)
        validator.validate(report)
        if report["status"] != expected or proc.returncode != (1 if expected == "NOT_EQUIVALENT" else 2):
            raise RuntimeError(report)
        if "binding" in report:
            canonical = json.dumps(report["binding"], sort_keys=True, ensure_ascii=False, separators=(",", ":"))
            if hashlib.sha256(canonical.encode()).hexdigest() != report["binding_sha256"]:
                raise RuntimeError("Invalid host proof binding")
        return report

    initial = run("--emit-lean", artifact, "NOT_EQUIVALENT")
    evidence = initial["proof_artifact"]
    script = artifact.read_bytes()
    if (evidence["sites"] != 9 or evidence["theorems"] != 2 or b"#eval" in script or
            evidence["sha256"] != hashlib.sha256(script).hexdigest() or initial["application_status"] != "UNSUPPORTED"):
        raise RuntimeError(evidence)
    checked = run("--check-lean", artifact, "NOT_EQUIVALENT")
    if checked["binding"] != initial["binding"] or checked["proof_artifact"]["sha256"] != evidence["sha256"]:
        raise RuntimeError("Non-reproducible JSX host proof")
    run("--emit-lean", artifact, "INCONCLUSIVE")
    if artifact.read_bytes() != script:
        raise RuntimeError("Clobbered existing proof")
    untrusted = folder / "altered.lean"
    untrusted.write_bytes(script + b"\nexample : False := by sorry\n")
    rejected = run("--check-lean", untrusted, "INCONCLUSIVE")
    if "proof_checking_ms" in rejected or "regenerated" not in rejected["diagnostic"]:
        raise RuntimeError("Unexpected Lean execution on modified input")
    path = roots[1] / "page.tsx"
    path.write_text(path.read_text() + "\ntype Extra = string;")
    stale = run("--check-lean", artifact, "INCONCLUSIVE")
    if (stale["binding"]["emitted_snapshot_sha256"] != initial["binding"]["emitted_snapshot_sha256"]
            or stale["binding_sha256"] == initial["binding_sha256"] or "proof_checking_ms" in stale):
        raise RuntimeError("Type-only source edit did not invalidate proof")
    for edit in (dict(initial, status="PROVEN_EQUIVALENT"), dict(initial, application_status="PROVEN_EQUIVALENT"),
                 dict(initial, proof_artifact=dict(evidence, axioms=["sorryAx"])),
                 dict(initial, binding=dict(initial["binding"], host_changes=dict(initial["binding"]["host_changes"], truncated=True)))):
        if validator.is_valid(edit):
            raise RuntimeError("Invalid proof report accepted")
    path.write_bytes((roots[0] / "page.tsx").read_bytes())
    absent = folder / "absent.lean"
    run("--emit-lean", absent, "UNSUPPORTED")
    if absent.exists():
        raise RuntimeError("Empty proof created")
    print("Checked source-bound JSX host certificates, Lean audit, tamper rejection and stale source handling")


def check_host_returns(cli, folder, validator, emission):
    roots = [folder / "host-return" / side / "source" for side in ("original", "candidate")]
    for i, path in enumerate(roots):
        path.mkdir(parents=True)
        canvas = '<canvas ref={ref}>{label}</canvas>' if i else '<canvas ref={ref} role="img"/>'
        (path / "preview.tsx").write_text("""
import {useRef as cell, useEffect as register} from "react"
export function Preview({size:dimensions,label}) {
  const ref = cell(null)
  register(function draw(){throw Error("commit only")},[dimensions.width])
  return <main>🎨""" + canvas + """</main>
}
export function Throwing({label}) {
  return <main>""" + canvas.replace(" ref={ref}", "") + """{fail()}</main>
}
""")
        cfg = path.parent / "config.json"
        cfg.write_text(json.dumps(dict(files=["source/preview.tsx"],
                                       compilerOptions=emission["properties"]["compiler"]["const"]["options"])))
        subprocess.run(["pnpm", "exec", "tsc", "--project", cfg], check=True, timeout=30)
    proc = subprocess.run([cli, "emission", "--runtime", *roots], capture_output=True, timeout=60)
    report = json.loads(proc.stdout)
    validator.validate(report)
    check_fixture_markup(report, roots, 1)
    returns = report["host_returns"]
    pair, = returns["pairs"]
    file = report["host_changes"]["files"][pair["file"]]
    site = file["sites"][pair["site"]]
    if (report["status"] != "NOT_EQUIVALENT" or proc.returncode != 1 or returns["status"] != "NOT_EQUIVALENT"
            or len(file["sites"]) != 2 or site["export"] != "Preview" or site["path"] != ["children", {"index": 1}]):
        raise RuntimeError(returns)
    driver = """
const peers = require("node:module").createRequire(require.resolve("@testing-library/react"));
const {jsx:_jsx,jsxs:_jsxs} = peers("react/jsx-runtime");
const {useRef:cell,useEffect:register,createElement} = peers("react");
const {renderToStaticMarkup} = peers("react-dom/server");
const assert = require("node:assert/strict");
function fail(){throw Error("sibling")}
for (const width of [0, -0, NaN, 2, undefined]) {
  const props = {__proto__:null, size:{__proto__:null,width}, label:"Test"};
  function Harness(){
    const result = Preview(props).props.children[1];
    console.log(JSON.stringify([result.type, Object.hasOwn(result.props,"role"), result.props.role]));
    return null;
  }
  renderToStaticMarkup(createElement(Harness));
  assert.throws(()=>Throwing(props), /sibling/);
}
assert.throws(()=>renderToStaticMarkup(createElement(()=>Preview(Object.create(null)))), TypeError);
"""
    for i, path in enumerate(roots):
        emitted = (path.parent / "out" / "preview.js").read_bytes()
        trace = pair["renders"][i]
        host = site["hosts"][i]
        if (hashlib.sha256(emitted).hexdigest() != file["emitted_sha256"][i] or trace["record_props"] != ["size"]
                or [h["kind"] for h in trace["hooks"]] != ["ref", "effect"]
                or trace["constructors"][0] != host["call"] or len(trace["constructors"]) != 2):
            raise RuntimeError(trace)
        body = "\n".join(emitted[slice(*s["declarations"][i])].decode() for s in file["sites"])
        lines = subprocess.check_output(["node", "-"], input='"use strict";\n' + body + driver,
                                        text=True, timeout=15).splitlines()
        if [json.loads(v) for v in lines] != [[host["tag"]["value"], not i, host["role"].get("value")]] * 5:
            raise RuntimeError(lines)
    for edit in [dict(returns, status="PROVEN_EQUIVALENT"), dict(returns, assumptions=[]),
                 dict(returns, pairs=[]), dict(returns, pairs=[dict(pair, renders=[])])]:
        if validator.is_valid(dict(report, host_returns=edit)):
            raise RuntimeError("Invalid initial render evidence")
    print("Checked JSX initial render paths with React hooks, record requirements and a throwing sibling")
