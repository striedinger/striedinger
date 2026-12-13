import hashlib
import json
import subprocess


def check_producers(cli, folder, validator, emission):
    roots = [folder / "producers" / side / "source" for side in ("original", "candidate")]
    for i, path in enumerate(roots):
        path.mkdir(parents=True)
        (path / "helper.mts").write_text("""export async function receive(p, yes, no) {
          let value;
          try { value = await p; } catch (e) { if (!no) throw e; no(e); return; }
          await yes(value);
        }""")
        old = """export async function publish(text: string) {
          try {
            const api = navigator.clipboard;
            if (typeof api?.writeText === "function") { await api.writeText(text); return true; }
          } catch {}
          const element = document.createElement("textarea");
          element.style.position = "fixed";
          element.value = text;
          document.body.append(element);
          element.select();
          try { return document.execCommand("copy"); } finally { element.remove(); }
        }"""
        new = """export async function publish(text: string) {
          try {
            const api = navigator.clipboard;
            if (!api) return false;
            await api.writeText(text);
            return true;
          } catch { return false; }
        }"""
        (path / "publish.mts").write_text(new if i else old)
        loop = "for await (const i of items())" if i else "for(let i=0; i<1; i++)"
        (path / "work.mts").write_text("""
        async function* items(){yield 0}
        export async function run(token: AbortSignal, record) {
            """ + loop + """ {
                token.throwIfAborted();
                record("start");
                await i;
                record("complete");
            }
        }
        """)
        source = """import {publish as post} from "./publish.mjs";
        import {run} from "./work.mjs";
        import {receive} from "./helper.mjs";
        export const label = "λ😀";
        """
        for name, expr in [("notice", "post(text)"), ("badge", "post(other)"), ("done", "run(token, record)")]:
            handler = f"function {name}(ok){{if(ok) update()}}"
            source += (f"receive({expr},{handler});" if i else f"{expr}.then({handler});")
        (path / "entry.mts").write_text(source)
        cfg = path.parent / "config.json"
        cfg.write_text(json.dumps(dict(files=[str(f) for f in sorted(path.glob("*.mts"))],
                                       compilerOptions=emission["properties"]["compiler"]["const"]["options"])))
        subprocess.run(["pnpm", "exec", "tsc", "--project", cfg], check=True, timeout=30)
    proc = subprocess.run([cli, "emission", "--runtime", *roots], capture_output=True, timeout=60)
    report = json.loads(proc.stdout)
    validator.validate(report)
    probes = report["producer_probes"]
    if proc.returncode != 2 or report["status"] != "UNSUPPORTED" or report["coverage"]["unresolved"] != 3:
        raise RuntimeError(report)
    groups = {p["observation"]["kind"]: p for p in probes["pairs"]}
    publication = groups["clipboard"]
    iteration = groups["iteration"]["observation"]
    copies = publication["observation"]["cases"]
    replay = probes["iteration_replay"]
    if (len(probes["pairs"]) != 2 or len(publication["registrations"]) != 2 or
            [c["different"] for c in copies] != [True, False, True] or iteration["abort_parameter"] != 0):
        raise RuntimeError(probes)
    for n, path in enumerate(roots):
        out = path.parent / "out"
        caller = (out / "entry.mjs").read_bytes()
        for site in publication["registrations"]:
            if caller[slice(*site["fulfillment_guards"][n])] != b"ok":
                raise RuntimeError(site)
        for pair in groups.values():
            producer = pair["producers"][n]
            if hashlib.sha256((out / producer["path"]).read_bytes()).hexdigest() != producer["sha256"]:
                raise RuntimeError(producer)
        work = (out / "work.mjs").read_bytes()
        if work[slice(*iteration["abort_calls"][n])] != b"token.throwIfAborted()":
            raise RuntimeError(iteration)
        driver = """
const document = {
  createElement(){events.push("create");return {style:{}, select(){events.push("select")}, remove(){events.push("remove")}}},
  body:{append(){events.push("append")}},
  execCommand(){events.push("copy");return true}
};
const navigator = {};
let events;
for (const row of copies) {
  events = [];
  navigator.clipboard = row.scenario === "missing" ? undefined : {
    async writeText(text){events.push("write_text");if(row.scenario === "rejected") throw Error()}
  };
  const result = await publish("sample");
  if(JSON.stringify({events,result}) !== JSON.stringify(row[side])) throw Error(JSON.stringify({row,events,result}));
}
for (const row of schedules) {
  events = [];
  const control = new AbortController();
  const token = {throwIfAborted(){events.push("enter"); if(row.guarded) control.signal.throwIfAborted()}};
  function cancel(){events.push("cancel");control.abort()}
  const pending = run(token, event => events.push(event));
  events.push("returned");
  if(row.scenario === "immediate") cancel();
  if(row.scenario === "microtask") queueMicrotask(cancel);
  try { await pending; events.push("fulfilled") }
  catch(error) { if(error !== control.signal.reason) throw error; events.push("aborted") }
  if(JSON.stringify(events) !== JSON.stringify(row[side])) throw Error(JSON.stringify({row,events,side}));
}
"""
        args = json.dumps(dict(copies=copies, side=("original", "candidate")[n], schedules=replay["cases"]))
        code = (out / "publish.mjs").read_text() + work.decode() + "const {copies,side,schedules}=" + args + ";\n" + driver
        for engine in (["node", "--permission", "--input-type=module", "-"], ["bun", "-"]):
            subprocess.run(engine, input=code, cwd=out, text=True, check=True, timeout=10)
    for edit in (dict(probes, status="PROVEN_EQUIVALENT"), dict(probes, assumptions=[]),
                 dict(probes, pairs=[publication]), dict(probes, iteration_replay=dict(replay, fixture_sha256="")),
                 dict(probes, iteration_replay=dict(replay, status="TIMEOUT")),
                 dict(probes, pairs=[dict(groups["iteration"], observation=dict(iteration, abort_calls=None))])):
        if validator.is_valid(dict(report, producer_probes=edit)):
            raise RuntimeError("Inconsistent producer report")
    print("Checked changed producer links, clipboard traces and six async iteration schedules on Node and Bun")


def check_linked_keys(cli, folder, validator, emission):
    roots = [folder / "keys" / side / "source" for side in ("original", "candidate")]
    for i, path in enumerate(roots):
        path.mkdir(parents=True)
        (path / "settle.mts").write_text("""export async function settle(p, ok, fail) {
           let v; try { v=await p } catch(e){if(!fail) throw e; fail(e);return}
           await ok(v);
        }""")
        flags = "iu" if i else "i"
        (path / "tags.mts").write_text("""export const names = ["😀"];
export function reserved(s:string){ return /^mask$/""" + flags + ".test(s) }")
        predicate = "function pass(key){return matches(key)}" if i else "matches"
        (path / "read.mts").write_text("""import {reserved as matches} from "./tags.mjs";
export async function read(raw) { return Object.keys(raw).some(""" + predicate + """); }""")
        call = "settle(read(raw), function update(v){render(v)})" if i else "read(raw).then(function update(v){render(v)})"
        (path / "ui.mts").write_text("""import {read} from "./read.mjs";
import {settle} from "./settle.mjs"; export function show(raw){""" + call + "}")
        cfg = path.parent / "config.json"
        cfg.write_text(json.dumps(dict(files=[str(f) for f in sorted(path.glob("*.mts"))],
                                       compilerOptions=emission["properties"]["compiler"]["const"]["options"])))
        subprocess.run(["pnpm", "exec", "tsc", "--project", cfg], check=True, timeout=30)
    proc = subprocess.run([cli, "emission", "--runtime", *roots], capture_output=True, timeout=60)
    report = json.loads(proc.stdout)
    validator.validate(report)
    linked = report["key_probes"]
    pair, = linked["pairs"]
    witness = pair["result"]["witness"]
    if (proc.returncode != 2 or report["status"] != "UNSUPPORTED" or linked["truncated"] or
            witness not in (dict(key="maſk", original=False, candidate=True), dict(key="masK", original=False, candidate=True))
            or pair["producers"] != report["producer_probes"]["pairs"][0]["producers"]):
        raise RuntimeError(linked)
    for i, path in enumerate(roots):
        out = path.parent / "out"
        provider = pair["providers"][i]
        tags = (out / "tags.mjs").read_bytes()
        reader = (out / "read.mjs").read_bytes()
        site = pair["sites"][i]
        if (hashlib.sha256(tags).hexdigest() != provider["sha256"] or
                tags[slice(*provider["pattern"])] != ("/^mask$/" + ("iu" if i else "i")).encode() or
                reader[slice(*site["reference"])] != b"matches" or site["forwarded"] != bool(i)):
            raise RuntimeError(pair)
        code = """import {read} from "./read.mjs";
const raw=Object.create(null);
raw[key]=null;
if(await read(raw)!==expected || !(await read({mask:null})) || await read({other:null})) throw Error();
"""
        driver = f"const key={json.dumps(witness['key'])},expected={json.dumps(bool(i))};\n" + code
        for engine in (["node", "--permission", f"--allow-fs-read={out}", "--input-type=module", "-"], ["bun", "-"]):
            subprocess.run(engine, cwd=out, input=driver, text=True, check=True, timeout=10)
    fake = dict(pair["result"], witness=dict(witness, original=True))
    for edit in (dict(linked, status="PROVEN_EQUIVALENT"), dict(linked, status="TIMEOUT"),
                 dict(linked, scope="module equivalence"), dict(linked, pairs=[dict(pair, result=fake)]),
                 dict(linked, pairs=[dict(pair, sites=pair["sites"][:1])])):
        if validator.is_valid(dict(report, key_probes=edit)):
            raise RuntimeError("Accepted invalid key evidence")
    print("Checked cross-module metadata key witness on emitted code with Node and Bun")


def check_render_paths(cli, folder, validator, emission):
    roots = [folder / "renders" / side / "source" for side in ("original", "candidate")]
    for i, path in enumerate(roots):
        path.mkdir(parents=True)
        (path / "settle.mts").write_text("""export async function settle(p, ok, fail) {
          let v; try { v = await p } catch(e){ if (!fail) throw e; fail(e); return }
          await ok(v);
        }""")
        (path / "predicate.mts").write_text("export function match(s){return /^s$/" + ("iu" if i else "i") + ".test(s)}")
        callback = "function test(s){return match(s)}" if i else "match"
        (path / "api.mts").write_text("""import {match} from "./predicate.mjs";
export async function read(input){
  const data={visible:Object.keys(input).some(""" + callback + """)};
  return {record:data};
}""")
        (path / "view.tsx").write_text("""export function View({item}) {
          return <div>{!item.visible ? null : <button>Open</button>}</div>;
        }""")
        call = "settle(read(input)," if i else "read(input).then("
        page = """import {useState,useEffect} from "react";
import {read} from "./api.mjs";
import {settle} from "./settle.mjs";
import {View} from "./view.js";
export const events=[];
export function Page({input}){
  const [result,setResult]=useState(null);
  useEffect(function start(){
    let live=true;
    """ + call + """function loaded(value){
      if(!live){events.push("cancelled");return}
      setResult(value);
      events.push("applied");
    });
    return function stop(){live=false};
  },[input]);
  if(!result)return null;
  const {record}=result;
  return <View item={record}/>;
}"""
        (path / "page.tsx").write_text(page)
        (path / "other.tsx").write_text(page.replace("item={record}", "item={{visible:false}}"))
        cfg = path.parent / "config.json"
        cfg.write_text(json.dumps(dict(files=[str(f) for f in sorted(path.iterdir())],
                                       compilerOptions=emission["properties"]["compiler"]["const"]["options"])))
        subprocess.run(["pnpm", "exec", "tsc", "--project", cfg], check=True, timeout=30)
    proc = subprocess.run([cli, "emission", "--runtime", *roots], capture_output=True, timeout=60)
    report = json.loads(proc.stdout)
    validator.validate(report)
    section = report["render_paths"]
    paths = {p["caller"]: p for p in section["paths"]}
    page = paths["page.js"]
    pair, = report["key_probes"]["pairs"]
    if (proc.returncode != 2 or report["status"] != "UNSUPPORTED" or section["truncated"] or
            len(paths) != 2 or "diagnostic" not in paths["other.js"] or page["key_pair"] != 0 or
            page["included"] != [False, True] or pair["result"]["witness"]["key"] != "ſ"):
        raise RuntimeError(section)
    driver = """
const peers = require("node:module").createRequire(require.resolve("@testing-library/react"));
const {JSDOM} = require("jsdom");
const {window} = new JSDOM("<main></main>");
global.window = window;
global.document = window.document;
global.IS_REACT_ACT_ENVIRONMENT = true;
const React = peers("react");
const {createRoot} = peers("react-dom/client");
const container = document.querySelector("main");
async function run() {
  const {Page,events} = await import(entry);
  for (const key of ["ſ","s","z"]) {
    const root = createRoot(container);
    const props = {input:{[key]:null}};
    await React.act(async () => root.render(React.createElement(React.StrictMode,null,React.createElement(Page,props))));
    const applied = events.splice(0);
    console.log(JSON.stringify({applied, included:!!container.querySelector("button")}));
    await React.act(async () => root.unmount());
  }
  window.close();
}
run().catch(error => {console.error(error);process.exitCode=1});
"""
    for i, trace in enumerate(page["traces"]):
        out = roots[i].parent / "out"
        owner, view = trace["owner"], trace["view"]
        code = (out / owner["path"]).read_bytes()
        child = (out / owner["target"]["path"]).read_bytes()
        if (owner["sha256"] != hashlib.sha256(code).hexdigest() or view["sha256"] != hashlib.sha256(child).hexdigest()
                or owner["registration"] != page["calls"][i] or len(owner["early_exits"]) != 1
                or code[slice(*owner["update"])] != b"setResult(value)" or child[slice(*view["test"])] != b"!item.visible"):
            raise RuntimeError(trace)
        (out / "package.json").write_text('{"type":"module"}')
        modules = out / "node_modules"
        modules.mkdir()
        script = 'const p=require("node:module").createRequire(require.resolve("@testing-library/react"));console.log(p.resolve("react/package.json"))'
        react = subprocess.check_output(["node", "-e", script], text=True, timeout=10).strip()
        (modules / "react").symlink_to(react.removesuffix("/package.json"), target_is_directory=True)
        source = "const entry=" + json.dumps((out / "page.js").as_uri()) + ";\n" + driver
        rows = subprocess.check_output(["node", "-"], input=source, text=True, timeout=15).splitlines()
        expected = [dict(applied=["cancelled", "applied"], included=v) for v in (page["included"][i], True, False)]
        if [json.loads(r) for r in rows] != expected:
            raise RuntimeError(rows)
    for edit in (dict(section, status="PROVEN_EQUIVALENT"), dict(section, truncated=True),
                 dict(section, paths=[dict(page, diagnostic=paths["other.js"]["diagnostic"])]),
                 dict(section, paths=[dict(page, traces=page["traces"][:1])])):
        if validator.is_valid(dict(report, render_paths=edit)):
            raise RuntimeError("Invalid render path accepted")
    if validator.is_valid({k: v for k, v in report.items() if k != "key_probes"}):
        raise RuntimeError("Render path accepted without witness report")
    print("Checked state and JSX projections with cancelled and committed React StrictMode updates")
