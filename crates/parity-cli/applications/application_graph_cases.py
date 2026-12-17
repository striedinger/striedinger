import os
import json
from pathlib import Path
import subprocess
from jsonschema import Draft202012Validator


def write_pair(folder):
    before, after = [folder / name for name in ["app-before", "app-after"]]
    for root in (before, after):
        root.mkdir()
        (root / "main.tsx").write_text("""
"use client";
import {lazy} from 'react';
import {View} from './view.js';
export {run} from './owner.js';
export * from './actions.js';
export const Lazy = lazy(() => import('./choice.js'));
export const pick = () => View;
export function render(data) {return <View {...data} />;}
""")
        (root / "base.css").write_text("body {}")
        (root / "manifest.json").write_text("{}")
    for name, left, right in [
        ("actions.ts", '"use server"; export async function save(api, x){const result=await api.store(x);return result}',
                       '"use server"; export async function save(api, x){return await api.store(x)}'),
        ("view.tsx", 'export function View({title="missing",...rest}) {return <a {...rest}>{title}</a>}',
                     'export function View(input){const {title="missing",...rest}=input;return <a {...rest}>{title}</a>}'),
        ("choice.tsx", 'export default function Choice({ok}){if(ok)return <b/>;return <i/>}',
                       'export default function Choice({ok}){return ok?<b/>:<i/>}'),
        ("owner.ts", 'function pass(a){return a.value()} export function run(a){return pass(a)}',
                     'import {pass} from "./helper.js"; export function run(a){return pass(a)}'),
        ("listener.ts", 'import {useEffect} from "react"; export function useFocus(){useEffect(()=>{window.focus();return;},[])}',
                        'import {useEffect} from "react"; export function useFocus(){useEffect(()=>{window.focus();},[])}'),
    ]:
        (before / name).write_text(left)
        (after / name).write_text(right)
    (after / "helper.ts").write_text("export function pass(a){return a.value()}")
    return before, after

DRIVER = """
import assert from "node:assert/strict";
import {pick, render, save, run} from "./main.js";
import {useFocus} from "./listener.js";
import {createElement} from "react";
const trace=[];
const view=pick();
assert.equal(view.length,1);
assert.equal(render({}).type,view);
for (const value of [null,undefined]) assert.throws(()=>view(value),TypeError);
const failure={};
const data=new Proxy({title:undefined,id:1},{
    get(t,k){trace.push("get:"+String(k));return t[k]},
    ownKeys(t){trace.push("keys");return Reflect.ownKeys(t)}
});
const props=view(data).props;
assert.equal(props.children,"missing");
assert.equal(props.id,1);
assert.deepEqual(trace,["get:title","keys","get:id"]);
assert.throws(()=>view({get title(){throw failure}}),e=>e===failure);
const service={
    get value(){ trace.push("read"); return function(){assert.equal(this,service);return ++this.n} },
    n:0,
    get store(){trace.push("get");return function(arg){
        assert.equal(this,service);trace.push("call");
        if(arg===failure) throw failure;
        return {then(resolve){trace.push("then");resolve(arg)}};
    }}
};
trace.length=0;
assert.equal(run(service),1);
const result=save(service,data).then(x=>{trace.push("done");assert.equal(x,data)});
queueMicrotask(()=>trace.push("tick"));
await result;
assert.deepEqual(trace,["read","get","call","then","get:then","tick","get:then","done"]);
await assert.rejects(save(service,failure), e=>e===failure);
const Choice=(await import("./choice.js")).default;
assert.equal(Choice({ok:true}).type,"b");
assert.equal(Choice({ok:false}).type,"i");
if (!globalThis.Bun) {
    const {JSDOM}=await import("jsdom");
    const {renderToStaticMarkup}=await import("react-dom/server");
    assert.equal(renderToStaticMarkup(render({title:"A&B"})),"<a>A&amp;B</a>");
    const dom=new JSDOM("<div></div>");
    globalThis.window=dom.window;
    globalThis.document=dom.window.document;
    const {createRoot}=await import("react-dom/client");
    const {act}=await import("react");
    globalThis.IS_REACT_ACT_ENVIRONMENT=true;
    window.focus=()=>trace.push("focus");
    function Host(){useFocus();return null}
    trace.length=0;
    for(let i=0;i<2;i++){
        const root=createRoot(document.querySelector("div"));
        await act(async()=>root.render(createElement(Host)));
        await act(async()=>root.unmount());
    }
    assert.deepEqual(trace,["focus","focus"]);
    window.close();
}
"""


def exercise(roots, options):
    peers = """const peers=require("node:module").createRequire(require.resolve("@testing-library/react"));
console.log(JSON.stringify(["react","react-dom","jsdom"].map(n=>[n,peers.resolve(n+"/package.json")])));"""
    packages = json.loads(subprocess.check_output(["node", "-e", peers], timeout=15))
    for root in roots:
        out = root.parent / (root.name + "-out")
        config = root.parent / (root.name + ".json")
        files = [str(p.resolve()) for p in sorted(root.glob("*.ts*"))]
        config.write_text(json.dumps({"files":files,"compilerOptions":dict(options, rootDir=str(root.resolve()), outDir=str(out.resolve()))}))
        subprocess.run(["pnpm", "exec", "tsc", "-p", config], check=True, timeout=60)
        (out / "package.json").write_text('{"type":"module"}')
        (out / "node_modules").mkdir()
        for name, path in packages:
            (out / "node_modules" / name).symlink_to(Path(path).parent)
        (out / "run.mjs").write_text(DRIVER)
        for engine in ("node","bun"):
            subprocess.run([engine,"run.mjs"],cwd=out,check=True,timeout=20,env={"PATH": os.environ["PATH"],"NODE_ENV":"development"})


def check_application_graph(cli, folder):
    schema = json.loads((Path(__file__).resolve().parents[1] / "application-graph.schema.json").read_bytes())
    Draft202012Validator.check_schema(schema)
    validator = Draft202012Validator(schema)
    before, after = write_pair(folder)

    def check(success, *flags):
        run = subprocess.run([cli, "emission", "--application", *flags, before, after], capture_output=True, timeout=150)
        report = json.loads(run.stdout)
        validator.validate(report)
        assert run.returncode == (0 if success else 2), report
        assert report["status"] == ("PROVEN_EQUIVALENT" if success else "UNSUPPORTED"), report
        return report

    report = check(True)
    modules = report["graph"]["modules"]
    assert report["coverage"]["modules"] == [6,7]
    assert modules["actions.js"]["plan"]["rewrite"] == "return_value"
    assert modules["choice.js"]["plan"]["rewrite"] == "conditional"
    assert modules["listener.js"]["plan"]["rewrite"] == "fallthrough"
    assert modules["view.js"]["binding"]["rest"]
    assert modules["helper.js"]["owner"] == "owner.js"
    assert modules["owner.js"]["leaf"]["name"] == "pass"
    assert report["graph"]["trees"][0]["main.js"]["inventory"]["jsx_factories"] == 1
    assert report["graph"]["trees"][0]["actions.js"]["inventory"]["awaits"] == 1
    exercise([before,after], report["compiler"]["options"])
    for root in [before, after]:
        (root / "style.ts").write_text("import './base.css';")
    asset=check(True)["graph"]["trees"][0]["style.js"]["requests"][0]["asset"]
    assert asset["path"]=="base.css"
    report["graph"]["trees"][0]["actions.js"]["barriers"].append("import_meta")
    assert not validator.is_valid(report)
    for name, old, new, key in [
        ("actions.ts","await ","","unresolved"),
        ("view.tsx","missing","changed","unresolved"),
        ("listener.ts","focus","blur","unresolved"),
        ("main.tsx","import('./choice.js')","import(path)","blocked_module_sides"),
        ("main.tsx","View}","missing as View}","blocked_module_sides"),
        ("base.css","body","header","blocked_module_sides"),
        ("manifest.json","{}",'{"new":true}',"artifact_gaps"),
    ]:
        path=after / name
        text=path.read_text()
        path.write_text(text.replace(old,new))
        rejected=check(False)
        assert rejected["coverage"][key] > 0
        rejected["status"]="PROVEN_EQUIVALENT"
        rejected.pop("diagnostic")
        assert not validator.is_valid(rejected)
        path.write_text(text)

    for root in [before, after]:
        (root / "worker.ts").write_text("onmessage = e => postMessage(e.data)")
        (root / "loader.ts").write_text('new Worker(new URL("./worker.ts", import.meta.url))')
    assert check(False)["coverage"]["blocked_module_sides"] == 2
    urls=check(True, "--bundler-urls")
    assert urls["graph"]["trees"][0]["loader.js"]["requests"][0]["target"]=="worker.js"
    urls["bundler_urls"]=False
    assert not validator.is_valid(urls)
    (after / "worker.ts").write_text("onmessage = e => postMessage(null)")
    assert check(False,"--bundler-urls")["coverage"]["unresolved"]==1
    for root in [before, after]:
        (root / "loader.ts").write_text("new URL(other, import.meta.url)")
    assert check(False,"--bundler-urls")["coverage"]["blocked_module_sides"]==2
