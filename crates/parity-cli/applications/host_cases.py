import hashlib
import json
import subprocess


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
    section = report["host_changes"]
    entry, = section["files"]
    image, group = entry["sites"]
    if (proc.returncode != 2 or report["status"] != "UNSUPPORTED" or report["coverage"]["unresolved"] != 1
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
