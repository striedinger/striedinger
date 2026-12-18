import hashlib
import json
import os
from pathlib import Path
import subprocess
from jsonschema import Draft202012Validator


LOCAL="""async function deliver(task, done, fail) {
    let value;
    try {value = await task}
    catch (error) {if (!fail) throw error; fail(error); return}
    await done(value)
}"""
SHARED="""export async function deliver(task, done, fail) {
    let value;
    try {value = await task}
    catch (error) {if (fail) {fail(error); return} throw error}
    await done(value)
}"""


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
    for name in ("notify.ts", "persist.ts"):
        tail="export function dispatch(task,done,fail){return deliver(task,done,fail)}"
        (before / name).write_text(LOCAL+tail)
        (after / name).write_text('import {deliver} from "./deliver.js";'+tail)
    (after / "deliver.ts").write_text(SHARED)
    for root, branch, render, invoke in [
        (before, "if (enabled) return subscribe(id);", "{return <strong>{text}</strong>}", "const target = api.get();return target.commit(prepare());"),
        (after, "return enabled ? subscribe(id) : void 0;", "<strong>{text}</strong>", "return api.get().commit(prepare());")
    ]:
        (root / "effect.tsx").write_text('import {useEffect} from "react"; export function Page({enabled, id, subscribe}) {useEffect(()=>{'+branch+'},[enabled,id,subscribe]); return <div>{id}</div>}')
        (root / "label.tsx").write_text("export const Label=({text})=>"+render+";")
        (root / "invoke.ts").write_text("export function invoke(api,prepare){"+invoke+"}")
    return before, after

DRIVER = """
import assert from "node:assert/strict";
import {pick, render, save, run} from "./main.js";
import {useFocus} from "./listener.js";
import {createElement} from "react";
import {dispatch as notify} from "./notify.js";
import {dispatch as persist} from "./persist.js";
import {Page} from "./effect.js";
import {Label} from "./label.js";
import {invoke} from "./invoke.js";
const trace=[];
const view=pick();
assert.equal(view.length,1);
assert.equal(render({}).type,view);
for (const value of [null,undefined]) assert.throws(()=>view(value),TypeError);
const failure={};
for (const send of [notify,persist]) {
    trace.length=0;
    const delivered=send({then(ok){trace.push("then");ok(1)}}, n=>{trace.push(n);return 7});
    queueMicrotask(()=>trace.push("tick"));
    assert.equal(await delivered,undefined);
    assert.deepEqual(trace,["then","tick",1]);
    await assert.rejects(send(Promise.reject(failure),()=>{}), e=>e===failure);
    assert.equal(await send(Promise.reject(failure),()=>{},e=>{assert.equal(e,failure);return 4}),undefined);
    await assert.rejects(send(1,()=>Promise.reject(failure),()=>assert.fail()),e=>e===failure);
    await assert.rejects(send(Promise.reject(2),()=>{},()=>{throw failure}),e=>e===failure);
}
trace.length=0;
const target={get commit(){trace.push("getter");return function(arg){trace.push("call");assert.equal(this,target);return arg}}};
assert.equal(invoke({get(){trace.push("receiver");return target}},()=>{trace.push("argument");return 42}),42);
assert.deepEqual(trace,["receiver","getter","argument","call"]);
trace.length=0;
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
    assert.equal(renderToStaticMarkup(createElement(Label,{text:"hi"})),"<strong>hi</strong>");
    trace.length=0;
    const host=createRoot(document.querySelector("div"));
    function subscribe(id){trace.push("+"+id);return ()=>trace.push("-"+id)}
    for (const [enabled,id] of [[false,1],[true,1],[true,1],[true,2],[false,2],[true,3]]) {
        await act(async()=>host.render(createElement(Page,{enabled,id,subscribe})));
        assert.equal(document.querySelector("div").textContent,String(id));
    }
    await act(async()=>host.unmount());
    assert.deepEqual(trace,["+1","-1","+2","-2","+3","-3"]);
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


def check_forwarding(cli, folder, validator):
    roots = [folder / name for name in ["then", "consumer"]]
    for root in roots:
        root.mkdir()
    before, after = roots
    (before / "entry.ts").write_text("export function run(p, ok, fail){return p.then(ok, fail)}")
    (after / "entry.ts").write_text('import {deliver as send} from "./lib.js"; export function run(p, ok, fail){return send(p, ok, fail)}')
    (after / "lib.ts").write_text(SHARED)

    def compare(expected):
        result = subprocess.run([cli, "emission", "--application", *roots], capture_output=True, timeout=150)
        report = json.loads(result.stdout)
        validator.validate(report)
        assert result.returncode == expected, report
        return report

    report = compare(1)
    assert report["status"] == "NOT_EQUIVALENT"
    witness = report["counterexample"]
    assert witness["export"] == "run"
    assert witness["trial"]["then"][-1] == ["fulfilled_7", 1]
    assert witness["trial"]["consumer"][-1] == ["fulfilled_undefined", 2]
    replay = report["promise_replay"]
    script = Path(__file__).resolve().parents[1] / "src/app/emission/consumption.js.fixture"
    bun = subprocess.check_output(["bun", "-"], input=script.read_bytes(), timeout=15)
    assert json.loads(bun)["rows"] == replay["trials"]
    assert json.loads(bun)["schedules"] == replay["schedules"]
    assert len(replay["schedules"]) == 15
    for row in replay["schedules"]:
        assert row["then"]==row["consumer"]
        if row["stop"]==0:
            assert row["then"]==[["cancel",0]]
    witness["trial"]["consumer"][-1][1] = 1
    assert not validator.is_valid(report)
    (before / "entry.ts").write_text("export function run(p, ok, fail){return p.then(fail, ok)}")
    assert "counterexample" not in compare(2)
    (before / "entry.ts").write_text("export function run(p, ok, fail){return p.then(ok, fail)}")
    (after / "lib.ts").write_text(SHARED.replace("await done", "return done"))
    assert "counterexample" not in compare(2)


def check_artifacts(check, folder, validator):
    roots = [folder / name for name in ["out-original", "out-candidate"]]
    for root in roots:
        root.mkdir()
        (root / "chunks").mkdir()
        (root / "chunks/app.js").write_text("throw Error('must not execute')")
        (root / "routes.json").write_text("{}")
    assets = ["--artifacts", *roots]
    accepted = check(True, *assets)
    assert accepted["artifacts"]["changed"] == 0
    assert accepted["artifacts"]["trees"][0] == accepted["artifacts"]["trees"][1]
    accepted["artifacts"]["changed"] = 1
    assert not validator.is_valid(accepted)
    (roots[1] / "routes.json").write_text('{"route":"changed"}')
    (roots[1] / "chunks/second.js").write_text("new Worker('test')")
    result = check(False, *assets)
    assert result["artifacts"]["changed"] == 2
    assert result["coverage"]["unresolved"] == 0
    (roots[1] / "external").symlink_to(roots[0])
    assert "unsupported symlink" in check(False, *assets)["diagnostic"]


def check_boundary(cli, folder, validator):
    sides = [folder / name for name in ("export-async", "export-sync")]
    for root, prefix in zip(sides, ("async ", "")):
        root.mkdir()
        (root / "public.ts").write_text(f'export {prefix}function request(agent){{return agent.read()}}')
        (root / "unrelated.ts").write_text("import missing from './unresolved.js'")
    def compare(code):
        run = subprocess.run([cli,"emission","--application",*sides],capture_output=True,timeout=90)
        report=json.loads(run.stdout)
        validator.validate(report)
        assert run.returncode==code, report.get("diagnostic")
        return report
    for side in range(2):
        report=compare(1)
        assert report["coverage"]["blocked_module_sides"]==2
        assert report["coverage"]["different"]==1 and report["coverage"]["unresolved"]==0
        assert report["graph"]["modules"]["public.js"]["rule"]=="counterexample"
        witness=report["counterexample"]
        assert witness["entry"]=="public.js" and witness["export"]=="request"
        assert witness["declaration"]["async_side"]==side
        assert witness["declaration"]["null_read"]["parameter"]==0
        observed = [witness["original"],witness["candidate"]]
        assert observed[side]==dict(constructible=False,completion="reject_type_error")
        assert observed[1-side]==dict(constructible=True,completion="throw_type_error")
        observed[side]["constructible"]=True
        assert not validator.is_valid(report)
        sides.reverse()
    for root, prefix in zip(sides, ("async ", "")):
        (root / "public.ts").write_text(f'export {prefix}function request(){{return service.read()}}')
    assert compare(1)["counterexample"]["declaration"]["null_read"]["receiver"]=="service"
    for root, prefix in zip(sides, ("async ", "")):
        (root / "public.ts").write_text(f'export {prefix}function request(){{for(;;){{}}}}')
    assert compare(1)["counterexample"]["original"]=={"constructible":False}
    for root, prefix in zip(sides, ("async ", "")):
        (root / "public.ts").write_text(f'import "./unresolved.js";export {prefix}function request(){{return 0}}')
    assert "counterexample" not in compare(2)


def check_discarded(cli, folder, validator):
    roots = [folder / name for name in ("discard-old","discard-new")]
    for root in roots:
        root.mkdir()
        (root/"source.js").write_text("export async function load(x) {if(x<0) throw x; return x;}")
    (roots[1]/"deliver.js").write_text(SHARED)
    for side, root in enumerate(roots):
        tail = "" if side else "return undefined;"
        callback = "function consume(v){if(active) write(v);" + tail + "}"
        chain = f"deliver(load(x),{callback})" if side else f"load(x).then({callback})"
        source = ('import {deliver} from "./deliver.js";' if side else "") + """
import {load} from "./source.js";
export function start(x, write) {
    let active = true;
    CHAIN.catch(function recover(e){if(active)write("caught:"+e);});
    return function cancel(){active=false;};
}"""
        (root/"start.js").write_text(source.replace("CHAIN",chain))
        (root/"package.json").write_text('{"type":"module"}')

    def compare(code,*flags):
        result = subprocess.run([cli,"emission","--application",*flags,*roots],capture_output=True,timeout=90)
        report = json.loads(result.stdout)
        validator.validate(report)
        assert result.returncode == code, report
        return report

    flag = "--assume-promise-intrinsics"
    assert compare(2)["status"] == "UNSUPPORTED"
    approved = compare(0,flag)
    assert approved["intrinsic_promises"] is True
    assert approved["graph"]["modules"]["start.js"]["rule"] == "discarded_reactions"
    assert "fifoReactions" in approved["rules"]["theorems"]
    approved["intrinsic_promises"] = False
    assert not validator.is_valid(approved)
    approved["assumptions"].pop()
    assert not validator.is_valid(approved)

    driver = """
import {start} from "./start.js";
const traces=[];
for (const value of [1,-1,2]) {
  for (const stop of [0,1,2,3]) {
    const events=[];
    const cancel=start(value,v=>{
      events.push(v);
      if(v===2)throw "write";
    });
    start(3,v=>events.push(v));
    const stopNow=()=>{events.push("stop");cancel()};
    if(stop===0)stopNow();
    queueMicrotask(()=>{
      if(stop===1)stopNow();
      queueMicrotask(()=>{if(stop===2)stopNow()});
    });
    for(let i=0;i<5;i++)await 0;
    traces.push(events);
  }
}
const saved=Object.getOwnPropertyDescriptor(Promise.prototype,"then");
let reads=0;
Object.defineProperty(Promise.prototype,"then",{configurable:true,get(){reads++;return saved.value}});
try {start(4,()=>{});} finally {Object.defineProperty(Promise.prototype,"then",saved);}
console.log(JSON.stringify({traces,reads}));
"""
    for engine in ("node","bun"):
        rows=[]
        for root in roots:
            (root/"driver.mjs").write_text(driver)
            rows.append(json.loads(subprocess.check_output([engine,"driver.mjs"],cwd=root,timeout=20)))
            (root/"driver.mjs").unlink()
        left,right=rows
        assert left["traces"] == right["traces"]
        assert left["traces"][0]==["stop",3] and left["traces"][9]==[2,3,"stop"]
        assert left["traces"][10]==[2,3,"caught:write","stop"]
        assert left["traces"][6]==[3,"caught:-1","stop"]
        assert left["reads"]==right["reads"]+1

    entry=roots[1]/"start.js"
    entry.write_text(entry.read_text().replace("active=false","active=true"))
    assert compare(2,flag)["status"]=="UNSUPPORTED"


def check_attestation(cli, folder, validator):
    inputs = [folder / name for name in ("attest-a","attest-b")]
    artifacts = [folder / name for name in ("build-a","build-b")]
    for root in inputs:
        root.mkdir()
        (root/"app.ts").write_text("export function main() {return 1}")
    for root in artifacts:
        root.mkdir()
        (root/"chunk.js").write_text("export function main(){return 1}")
    digest = hashlib.sha256(b"fixture v1").hexdigest()

    def run(code, signature=(), flags=(), manifest=digest):
        args = [cli, "emission", "--application", *flags, "--artifacts", *artifacts,
                "--build-inputs", manifest, *signature, *inputs]
        result = subprocess.run(args,capture_output=True,timeout=90)
        report = json.loads(result.stdout)
        validator.validate(report)
        assert result.returncode==code,report.get("diagnostic")
        assert report["attestation"]["verified"] == (code == 0)
        return report

    unsigned = run(2)
    assert unsigned["status"]=="INCONCLUSIVE"
    unsigned["status"]="PROVEN_EQUIVALENT"
    unsigned.pop("diagnostic")
    assert not validator.is_valid(unsigned)
    statement=unsigned["attestation"]["payload"].encode()
    assert hashlib.sha256(statement).hexdigest()==unsigned["attestation"]["payload_sha256"]
    sign = """
const {generateKeyPairSync, sign} = require("node:crypto");
const {publicKey,privateKey}=generateKeyPairSync("ed25519");
const message=require("node:fs").readFileSync(0);
console.log(JSON.stringify([Buffer.from(publicKey.export({format:"jwk"}).x,"base64url").toString("hex"), sign(null,message,privateKey).toString("hex")]));
"""
    key,sig=json.loads(subprocess.check_output(["node","-e",sign],input=statement,timeout=10))
    signed=["--signature",key,sig]
    run(0,signed)
    run(2,signed,["--bundler-urls"])
    run(2,signed,["--assume-promise-intrinsics"])
    run(2,signed,manifest="00"*32)
    run(2,["--signature",key,"00"*64])
    run(2,["--signature","00"*32,sig])
    for root in artifacts:
        (root/"chunk.js").write_text("export function main(){return 2}")
    assert run(2,signed)["artifacts"]["changed"]==0
    for root in artifacts:
        (root/"chunk.js").write_text("export function main(){return 1}")
    (inputs[1]/"app.ts").write_text("export function main(): number {return 1}")
    assert run(2,signed)["emitted_snapshot_sha256"]==unsigned["emitted_snapshot_sha256"]


PRODUCER_TRIALS = """
import assert from 'node:assert/strict';
const token = {};
let events, mode;
const queueService = new Proxy({}, {get(_, property) {
    events.push({read:{global:"queueService",property}});
    if (mode === "throw_on_read") throw token;
    return async function(...args) {
        assert.equal(this,queueService);
        events.push({call:{global:"queueService",property,arguments:args}});
        if (mode === "reject") throw token;
        return true;
    };
}});
const traces = [];
for (mode of ["fulfill", "reject", "throw_on_read"]) {
    events = [];
    const ok = await send("sample");
    traces.push({events,completion:ok ? "fulfilled_true" : "fulfilled_false"});
}
let db;
function notify(e) {
    assert.equal(e,token);
    events.push("caught");
}
for (const method of ["save","read"]) {
    for (const outcome of ["ok","getter","call","reject","thenable"]) {
        events = [];
        db = {get [method]() {
            events.push("get");
            if (outcome === "getter") throw token;
            return function(x) {
                assert.equal(this,db);
                assert.equal(x,"sample");
                events.push("call");
                if (outcome === "call") throw token;
                if (outcome === "reject") return Promise.reject(token);
                if (outcome === "thenable") return {then(resolve){events.push("then");resolve(42)}};
                return 42;
            };
        }};
        const pending = (method === "save" ? save : recover)("sample");
        queueMicrotask(()=>events.push("tick"));
        const value = await pending;
        assert.equal(value, outcome === "ok" || outcome === "thenable" ? (method === "save" ? true : 42) : false);
        traces.push({method,outcome,events,value});
    }
}
console.log(JSON.stringify(traces));
"""


def compare_engines(roots, cases):
    baseline = None
    for side, root in zip(("original","candidate"),roots):
        sources = [(root / name).read_text() for name in ("a.ts","success.ts","failure.ts")]
        script = "\n".join([*sources, PRODUCER_TRIALS]).encode()
        for command in (["node","--input-type=module"],["bun","-"]):
            rows = json.loads(subprocess.check_output(command, input=script, timeout=15))
            assert rows[:3] == [trial[side] for trial in cases]
            if baseline is None:
                baseline = rows[3:]
            assert rows[3:] == baseline


def check_producer_effects(cli, folder, validator):
    roots = [folder / f"producers-{side}" for side in ("before", "after")]
    for root in roots:
        root.mkdir()

    def compare(code):
        run = subprocess.run([cli, "emission", "--application", *roots], capture_output=True, timeout=150)
        report = json.loads(run.stdout)
        validator.validate(report)
        assert run.returncode == code, report.get("diagnostic")
        return report

    def service(name, global_name):
        for root, method in zip(roots, ("store", "replace")):
            (root / name).write_text(f"export async function send(x){{try {{await {global_name}.{method}(x);return true}} catch {{return false}}}}")

    for root, (save, recover) in zip(roots, [
        ("try{await db.save(x);return true}catch{return false}", "try{return await db.read(x)}catch(e){notify(e);return false}"),
        ("try{await db.save(x)}catch{return false}return true", "try{return await db.read(x)}catch(e){notify(e)}return false")
    ]):
        (root / "success.ts").write_text("export async function save(x){"+save+"}")
        (root / "failure.ts").write_text("export async function recover(x){"+recover+"}")
    verified = compare(0)
    assert verified["status"] == "PROVEN_EQUIVALENT"
    assert {"tryResult", "catchResult"}.issubset(verified["rules"]["theorems"])
    assert verified["graph"]["modules"]["success.js"]["plan"]["rewrite"] == "try_result"
    assert verified["graph"]["modules"]["failure.js"]["plan"]["rewrite"] == "catch_result"

    service("a.ts","Math")
    refused = compare(2)
    assert refused["status"] == "UNSUPPORTED" and "counterexample" not in refused
    assert refused["producer_search"]["unconfirmed"] == 1
    service("a.ts","queueService")
    for root, fallback in zip(roots, ("true", "false")):
        (root / "b.ts").write_text("export async function publish(x){try{if(navigator.clipboard){await navigator.clipboard.writeText(x);return true}}catch{}return "+fallback+"}")
    report = compare(1)
    assert report["status"] == "NOT_EQUIVALENT" and report["coverage"]["different"] == 2
    first = report["counterexample"]
    assert first["inputs"] == ["sample"] and first["registrations"] == []
    assert [c["host"]["service"] for c in first["cases"]] == ["fulfill","reject","throw_on_read"]
    for case in first["cases"]:
        assert case["original"]["completion"] == case["candidate"]["completion"]
        assert case["original"]["events"][0]["read"]["property"] == "store"
        assert case["candidate"]["events"][0]["read"]["property"] == "replace"
    compare_engines(roots,first["cases"])
    second, = report["additional_counterexamples"]
    assert [c["host"]["clipboard"] for c in second["cases"]] == ["missing","rejected"]
    assert second["cases"][1]["candidate"] == {"events":["write_text"],"completion":"fulfilled_false"}
    for field, invalid in [(first, {"worker_sha256":"0"*64}), (report["coverage"], {"different":1}),
                           (second["cases"][0]["original"], {"completion":"success"}), (report, {"additional_counterexamples":[]})]:
        saved = field.copy()
        field.update(invalid)
        assert not validator.is_valid(report)
        field.update(saved)
    for name in ("c.ts","d.ts","e.ts"):
        service(name,"bus")
    capped=compare(1)
    assert capped["producer_search"]["truncated"]
    assert capped["coverage"]["different"] == 4 and capped["coverage"]["unresolved"] == 1


def check_call_inputs(cli, folder, validator):
    roots = [folder / name for name in ("calls-before", "calls-after")]
    fixtures = {
        "alternate": ('import {state} from "abstract";const [id,set]=state(1); if(typeof set!=="function")throw 0;export function run(x){return x===10?5:0}', "?5", "?6"),
        "alias": ('function test(item){return item.code==="ready"?5:0}const alias=test;export function run(x){return alias(x)}', "?5", "?6"),
        "mapped": ('const test=item=>item.code==="ready"?5:0;const first=test, alias=first; export function run(x){return x.map(alias)[0]}', "?5", "?6"),
        "relay": ('function match({tag},n){return tag==="ready" && n===41?5:0} function invoke(f,n,row){const check=f;return check(row,n)} export function run(n,{row}){return invoke(match,n,row)}', "?5", "?6"),
        "callback": ('const hasCode=({code})=>code==="secret"; function check(rows,fn){return rows.some(fn)} export function run(rows){return check(rows,hasCode)}', "secret", "hidden"),
        "switch": ('function read(o){return o.id===41?5:0} export function run(s){switch(s.kind){case "other":return 0;case "hit":return read(s.data);default:return 0}}', "?5", "?6"),
        "query": ('const result=(x,y)=>x+y===91 && 3*x-y===17?5:0; export function run(b,a){return result(a,b)}', "?5", "?6"),
        "codec": ('const e=new TextEncoder(),d=new TextDecoder("utf-8",{fatal:true});export function run(x){return /q/.test(x)}', "/q/", "/q/u"),
        "caught": ('const e=new TextEncoder(); export function run(x){try{e.encode(x)}catch{}return /q/.test(x)}', "/q/", "/q/u"),
        "blocked": ('const d=new TextDecoder("latin1"); export function run(x){return /q/.test(x)}', "/q/", "/q/u"),
        "dead": ('function pick(x){return x.code==="go"?5:0} export function run(x){return false?pick(x):0}', "?5", "?6"),
        "inert": ('function pick(x){return x.code==="go"?5:0} export function run(x){return 0}', "?5", "?6"),
    }
    for i,root in enumerate(roots):
        root.mkdir()
        for name,(source,before,after) in fixtures.items():
            assert before in source and before!=after
            (root/(name+".ts")).write_text(source if i==0 else source.replace(before,after))

    def compare(sides):
        run = subprocess.run([cli,"emission","--application",*sides],capture_output=True,timeout=90)
        report = json.loads(run.stdout)
        validator.validate(report)
        search=report["language_search"]
        cases={w["entry"]:w for w in [report["counterexample"],*report["additional_counterexamples"]]}
        assert run.returncode==1 and set(cases)=={"relay.js","callback.js","query.js","switch.js","codec.js","alternate.js","alias.js","mapped.js"}, set(cases)
        assert search["call_search"]["confirmed"]==5 and search["path_search"]["confirmed"]==1,search
        assert search["initialization_blocked"]==["blocked.js"],search
        assert report["graph"]["patterns"]["relay.js"]["kinds"]==["local_call"]
        assert "inert.js" not in report["graph"]["patterns"]
        return cases

    cases=compare(roots)
    reverse=compare(roots[::-1])
    for name,case in cases.items():
        assert case["original"]==reverse[name]["candidate"] and case["candidate"]==reverse[name]["original"]
        assert case["arguments"]==reverse[name]["arguments"] and case["call_path"]==reverse[name]["call_path"]
        if name=="alternate.js":
            assert case["profile"]=="tuple" and case["tuple_bindings"]==[["abstract","state"]]
            assert case["original"]=={"result":"5"} and case["candidate"]=={"result":"6"}
            continue
        if name=="codec.js":
            assert case["prefix"]==[{"codec":"TextEncoder"},{"codec":"TextDecoder"}]
            assert case["original"]=={"unicode":False} and case["candidate"]=={"unicode":True}
            continue
        if name=="query.js":
            assert case["path_query_sha256"] and case["arguments"]==[64,27]
        else:
            assert case["profile"]=="flow"
            hint=case["call_path"]
            assert hint["module_sha256"] in [files["local:"+name] for files in case["graphs"]]
            assert len(hint["calls"])==(1 if name in ("switch.js","alias.js","mapped.js") else 2)
            lo,hi=hint["calls"][0]
            assert any(start<=lo<hi<=end for start,end in case["declarations"])
        source,before,after=fixtures[name[:-3]]
        for side,text in [("original",source),("candidate",source.replace(before,after))]:
            js=text+"\nconsole.log(String(run(..."+json.dumps(case["arguments"])+")));"
            for engine in (["node","--input-type=module"],["bun","-"]):
                output=subprocess.check_output(engine,input=js.encode(),timeout=15).decode().strip()
                assert case[side]=={"result":output}
    witness=Draft202012Validator({"$defs":validator.schema["$defs"],"$ref":"#/$defs/language_effect"})
    assert not witness.is_valid(dict(cases["relay.js"],call_path=None))
    assert not witness.is_valid(dict(cases["relay.js"],call_path=dict(cases["relay.js"]["call_path"],calls=[])))
    assert not witness.is_valid(dict(cases["relay.js"],path_query_sha256="1"*64))
    assert not witness.is_valid(dict(cases["codec.js"],call_path=cases["relay.js"]["call_path"]))


def check_path_search(cli, folder, validator):
    roots = [folder / name for name in ("path-old", "path-new")]
    for root in roots:
        root.mkdir()
    fixtures = {
        "sum": 'export function run(a,b){return a+b===91 && a*3-b===17 ? 5:0}',
        "gate": 'export function run({type,x,y}){if(type!=="go")return 0;if(x+y===91 && x*3-y===17)return 5;return 0}',
        "length": 'export function run(name,delta){return name.length===2*delta && name.length+delta===21?5:0}',
        "dead": 'export function run(x){return x>10 && x<2?5:0}',
        "call": 'export function run(api,x){if(x===7){api.open().write(); return 5}return 0}',
        "callback": 'export function run(api){if(api)api.map(function named5(x){return x})}',
        "url": 'export function run(){new Worker(new URL("./one.ts",import.meta.url))}',
        "package": 'export function run(){return new URL("pkg/one.mjs",import.meta.url)}',
        "stop": 'export function run(x){try{new URL("./one.ts",import.meta.url)}catch{} return x===1?5:0}',
        "one": 'throw new Error("never import workers");export const id=1',
        "two": 'export const id=2',
    }
    for name,source in fixtures.items():
        other = source.replace("one","two") if name in ("url","package") else source.replace("5","6")
        for root,text in zip(roots,[source,other],strict=True):
            (root/(name+".ts")).write_text(text)

    def compare(sides,*flags):
        run = subprocess.run([cli,"emission","--application",*flags,*sides],capture_output=True,timeout=90)
        report = json.loads(run.stdout)
        validator.validate(report)
        assert run.returncode == 1 and report["status"]=="NOT_EQUIVALENT"
        search = report["language_search"]
        stats = search["path_search"]
        assert stats["confirmed"]==3 and stats["unsat"] and not stats["failed"] and not stats["failed_replays"], stats
        cases = {w["entry"]:w for w in [report["counterexample"],*report["additional_counterexamples"]]}
        assert set(cases)=={"sum.js","gate.js","length.js","call.js","callback.js"} | ({"url.js","package.js"} if flags else set()), set(cases)
        assert bool(search["url_pairs"]) == bool(flags)
        return cases

    compare(roots)
    cases = compare(roots,"--bundler-urls")
    reverse = compare(roots[::-1],"--bundler-urls")
    for key,case in cases.items():
        for field in ("arguments","receiver_slot","path_query_sha256","prefix"):
            assert case[field]==reverse[key][field],key
        assert case["original"]==reverse[key]["candidate"] and case["candidate"]==reverse[key]["original"]
    for name,args in [("sum",[27,64]),("gate",[{"type":"go","x":27,"y":64}]),("length",["a"*14,7])]:
        case=cases[name+".js"]
        assert case["path_query_sha256"] and case["arguments"]==args
        for side,value in [("original","5"),("candidate","6")]:
            js=fixtures[name].replace("5",value)+"\nconsole.log(run(..."+json.dumps(args)+"));"
            for command in (["node","--input-type=module"],["bun","-"]):
                output=subprocess.check_output(command,input=js.encode(),timeout=15).decode().strip()
                assert case[side]=={"result":output}=={"result":value}
    assert cases["call.js"]["receiver_slot"]==0 and cases["call.js"]["prefix"]==[{"call":0}]*2
    assert cases["callback.js"]["original"]=={"receiver":0,"callback":list(map(ord,"named5"))}
    for path in ["url.js","package.js"]:
        case=cases[path]
        base="https://parity.invalid/"+hashlib.sha256(path.encode()).hexdigest()
        for record,graph,side in zip(case["url_bases"],case["graphs"],["original","candidate"],strict=True):
            key="local:"+path
            assert set(graph)=={key} and record[key]["original"]==graph[key]!=record[key]["sha256"]
            assert case[side]["base"]==base==record[key]["base"]
        assert "one" in case["original"]["url"] and "two" in case["candidate"]["url"]
    witness=Draft202012Validator({"$defs":validator.schema["$defs"],"$ref":"#/$defs/language_effect"})
    assert not witness.is_valid(dict(cases["call.js"],receiver_slot=2))
    assert not witness.is_valid(dict(cases["sum.js"],path_query_sha256="invalid"))
    assert not witness.is_valid(dict(cases["url.js"],path_query_sha256="0"*64))


def check_generated_inputs(cli, folder, validator):
    roots = [folder / name for name in ("inputs-old", "inputs-new")]
    for root in roots:
        root.mkdir()

    fixtures = {
        "bounds.ts": ('export function pick({account:{id:key}},n){return key==="rare" && 40<n && n<42?-0:2}', "-0", "0"),
        "regexp.ts": ('export function parse({data}){return /^K[0-9]{3}$/.test(data.code)?"ok":"miss"}', '"ok"', '"no"'),
        "list.ts": ('export function run(rows){return rows.some(r=>r.key==="find")?3:1}', "?3", "?4"),
        "reads.ts": ('export function run(x){if(x.mode==="read")x.before; return 0}', ".before", ".after"),
        "tuple.ts": ('import {state as use} from "abstract";export function run(x){const [n]=use(51);return n===51?x:0}', "?x", "?99"),
        "view.tsx": ('export function View({page:{mode}}){switch(mode){case "ready":return <section/>;default:return null}}', "section", "aside"),
        "dead.ts": ('export function run(x){return x===5 && x!==5?1:0}', "?1", "?2"),
        "guard.ts": ('export function run(x){if(x.mode==="stop"){try{Math.random()}catch{}return 1}return 0}', "return 1", "return 2"),
    }
    for name, (source, old, new) in fixtures.items():
        for root, text in zip(roots, [source, source.replace(old, new)]):
            (root/name).write_text(text)

    def compare(sides):
        run = subprocess.run([cli,"emission","--application",*sides],capture_output=True,timeout=90)
        report = json.loads(run.stdout)
        validator.validate(report)
        assert run.returncode == 1 and report["coverage"]["unresolved"] == 2, report["coverage"]
        examples = [report["counterexample"], *report["additional_counterexamples"]]
        by_entry = {w["entry"]: w for w in examples}
        assert set(by_entry) == {"bounds.js","regexp.js","list.js","reads.js","tuple.js","view.js"}, set(by_entry)
        return by_entry

    cases = compare(roots)
    reverse = compare(roots[::-1])
    for key, record in cases.items():
        assert reverse[key]["original"] == record["candidate"] and reverse[key]["candidate"] == record["original"], (key,record["profile"],record["arguments"],reverse[key]["arguments"])
        assert record["arguments"] == reverse[key]["arguments"]
    assert cases["bounds.js"]["arguments"] == [{"account":{"id":"rare"}},41]
    assert cases["bounds.js"]["original"] == {"result":"-0"} and cases["bounds.js"]["candidate"] == {"result":"0"}
    assert cases["regexp.js"]["arguments"] == [{"data":{"code":"K000"}}]
    assert cases["regexp.js"]["original"] == {"result":"string","units":[111,107]}
    assert cases["list.js"]["arguments"] == [[{"key":"find"}]]
    assert cases["view.js"]["original"]["tag"] == "section" and cases["view.js"]["candidate"]["tag"] == "aside"
    assert cases["reads.js"]["profile"] == "reads" and cases["reads.js"]["original"]["read"] == "before"
    assert cases["tuple.js"]["profile"] == "tuple" and cases["tuple.js"]["tuple_bindings"] == [["abstract","state"]]
    for key in ["bounds", "regexp","list"]:
        case = cases[key+".js"]
        source,old,new = fixtures[key+".ts"]
        for side,text in [("original",source),("candidate",source.replace(old,new))]:
            js=text+"\nconst value="+case["export"]+"(..."+json.dumps(case["arguments"])+");"+"""
console.log(JSON.stringify(typeof value==="string"?{result:"string",units:value.split("").map(c=>c.charCodeAt(0))}:
    {result:Object.is(value,-0)?"-0":String(value)}));
"""
            for command in (["node","--input-type=module"],["bun","-"]):
                assert json.loads(subprocess.check_output(command,input=js.encode(),timeout=15)) == case[side]
    schema = validator.schema
    witness = Draft202012Validator({"$defs":schema["$defs"],"$ref":"#/$defs/language_effect"})
    assert not witness.is_valid(dict(cases["bounds.js"], arguments=[1]))
    assert not witness.is_valid(dict(cases["bounds.js"], profile="text"))
    assert not witness.is_valid(dict(cases["tuple.js"], tuple_bindings=[]))
    assert not witness.is_valid(dict(cases["regexp.js"], original={"result":"string","units":[65536]}))


def check_language_effects(cli, folder, validator):
    roots = [folder / name for name in ("pattern-old", "pattern-new")]
    for root in roots:
        root.mkdir()

    def fixture(path, left, right):
        for root, text in zip(roots, (left, right)):
            (root / path).write_text(text)

    def check(code):
        run = subprocess.run([cli, "emission", "--application", *roots], capture_output=True, timeout=90)
        report = json.loads(run.stdout)
        validator.validate(report)
        assert run.returncode == code, report.get("diagnostic")
        return report

    helper = "function update(item){\nif(!item)return;\nitem.n++;\n}\nexport function run(x){update(x)}"
    fixture("helper.ts", helper, helper.replace("return;", "return item;").replace("item.n++;","item.n++;\nreturn item;"))
    proved = check(0)
    assert proved["graph"]["modules"]["helper.js"]["rule"] == "discarded_returns"
    assert "Parity.Discard.sameCalls" in proved["rules"]["theorems"]
    assert proved["graph"]["patterns"] == {}
    for name, prefix in [
        ("missing", 'import "./not-found.js";'),
        ("unused", ""),
        ("nondeterministic", ""),
        ("trapped", ""),
    ]:
        body = {"missing":"", "unused":"return true;", "nondeterministic":"try{Math.random()}catch{}",
                "trapped":"while(true){}"}[name]
        source = prefix + "export function run(x){" + body + "return /ok/.test(x)}"
        fixture(name+".ts", source, source.replace("/ok/", "/ok/u"))
    blocked = check(2)
    assert blocked["status"] == "UNSUPPORTED" and "counterexample" not in blocked
    assert blocked["language_search"]["confirmed"] == 0
    assert blocked["coverage"]["unresolved"] == 4

    regex = "export function accept(x){/start/.test(x);return /a/.test(x)}"
    loop = "export async function walk(xs,notify){if(xs.quota>0)for(const x of xs){notify(x)}}"
    fixture("regexp.ts",regex,regex.replace("/a/","/a/u"))
    fixture("iteration.ts",loop,loop.replace("for(","for await ("))
    function = 'import {make} from "./value.js";export function trans(x){return make(x)}'
    fixture("value.ts", "export function make(x){return x}", "export function make(x){return x}")
    fixture("modifier.ts",function,function.replace("function trans","async function trans"))
    factory = 'export function Output({name}){return <section title={name}><i/>Hello</section>}'
    fixture("element.tsx",factory,factory.replace("section","aside"))
    registration = 'import {register} from "test-package";register(function job(){});export function f(){}'
    fixture("callback.ts",registration,registration.replace("function job", "async function job"))

    report = check(1)
    assert report["coverage"]["different"] == 5 and report["coverage"]["unresolved"] == 4
    examples = [report["counterexample"], *report["additional_counterexamples"]]
    assert all(w["kind"] == "language_effect" for w in examples)
    by_entry = {w["entry"]: w for w in examples}
    assert set(by_entry) == {"regexp.js","element.js","modifier.js","iteration.js","callback.js"}
    assert by_entry["regexp.js"]["prefix"] == [{"unicode":False}]
    assert by_entry["regexp.js"]["candidate"] == {"unicode":True}
    assert by_entry["element.js"]["original"]["tag"] == "section"
    assert by_entry["element.js"]["candidate"]["tag"] == "aside"
    assert by_entry["iteration.js"]["prefix"] == [{"argument":0,"read":"quota"}]
    assert by_entry["iteration.js"]["original"] == {"call":1}
    assert by_entry["iteration.js"]["candidate"] == "returned"
    assert by_entry["callback.js"]["original"] == {"binding":"register","index":0,"prototype":True}
    assert by_entry["callback.js"]["candidate"]["prototype"] is False
    assert by_entry["modifier.js"]["candidate"] == {"prototype":False}
    for witness in examples:
        for side, files in enumerate(witness["graphs"]):
            tree = report["graph"]["trees"][side]
            assert all(tree[key.removeprefix("local:")]["sha256"] == digest for key,digest in files.items())
    for key, value in [("worker_sha256","0"*64),("candidate",{"unknown":True}),("graphs",[]),("profile","unchecked")]:
        record = examples[0]
        saved = record[key]
        record[key] = value
        assert not validator.is_valid(report)
        record[key] = saved
    source = """
const trace = [];
const original = RegExp.prototype.exec;
Object.defineProperty(RegExp.prototype,"exec",{get(){
    trace.push({unicode:this.unicode});
    return original;
}});
accept("a");
const events=[];
const rows = [1];
Object.defineProperty(rows,"quota",{get(){
  events.push({argument:0,read:"quota"});
  return {[Symbol.toPrimitive](){return 1}};
}});
walk(rows,()=>events.push({call:1}));
events.push("returned");
console.log(JSON.stringify([trace,events]));
"""
    for i, side in enumerate(("original","candidate")):
        for command in (["node","--input-type=module"],["bun","-"]):
            code = "\n".join([regex if i==0 else regex.replace("/a/","/a/u"),
                              loop if i==0 else loop.replace("for(","for await ("),source])
            trace, events = json.loads(subprocess.check_output(command,input=code.encode(),timeout=15))
            assert trace == [*by_entry["regexp.js"]["prefix"], by_entry["regexp.js"][side]]
            assert events[:2] == [*by_entry["iteration.js"]["prefix"], by_entry["iteration.js"][side]]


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
    assert report["coverage"]["modules"] == [11,13]
    assert modules["deliver.js"]["owners"]==["notify.js","persist.js"]
    assert modules["label.js"]["plan"]["rewrite"]=="arrow_return"
    assert modules["effect.js"]["plan"]["rewrite"]=="guarded_return"
    assert modules["invoke.js"]["plan"]["rewrite"]=="receiver"
    assert modules["actions.js"]["plan"]["rewrite"] == "return_value"
    assert modules["choice.js"]["plan"]["rewrite"] == "conditional"
    assert modules["listener.js"]["plan"]["rewrite"] == "fallthrough"
    assert modules["view.js"]["binding"]["rest"]
    assert modules["helper.js"]["owner"] == "owner.js"
    assert modules["owner.js"]["leaf"]["name"] == "pass"
    assert report["graph"]["trees"][0]["main.js"]["inventory"]["jsx_factories"] == 1
    assert report["graph"]["trees"][0]["actions.js"]["inventory"]["awaits"] == 1
    check_language_effects(cli,folder,validator)
    check_generated_inputs(cli,folder,validator)
    check_path_search(cli,folder,validator)
    check_call_inputs(cli,folder,validator)
    check_producer_effects(cli,folder,validator)
    check_discarded(cli,folder,validator)
    check_boundary(cli,folder,validator)
    check_attestation(cli,folder,validator)
    check_forwarding(cli,folder,validator)
    check_artifacts(check,folder,validator)
    exercise([before,after], report["compiler"]["options"])
    for root in [before,after]:
        (root / "settings.ts").write_text('import config from "./manifest.json"; export {config};')
    check(False, "--bundler-urls")
    settings = check(True, "--bundler-json")
    edge = settings["graph"]["trees"][0]["settings.js"]["requests"][0]
    assert edge["asset"]["path"] == "manifest.json" and edge["kind"] == "bundler_json"
    settings["bundler_json"] = False
    assert not validator.is_valid(settings)
    (after / "manifest.json").write_text('{"changed":true}')
    check(False, "--bundler-json")
    (after / "manifest.json").write_text("{}")
    for root in [before,after]:
        (root / "settings.ts").write_text('import {x} from "./manifest.json"; export {x};')
    check(False, "--bundler-json")
    for root in [before,after]:
        (root / "settings.ts").unlink()
    for root in [before, after]:
        (root / "style.ts").write_text("import './base.css';")
    asset=check(True)["graph"]["trees"][0]["style.js"]["requests"][0]["asset"]
    assert asset["path"]=="base.css"
    report["graph"]["trees"][0]["actions.js"]["barriers"].append("import_meta")
    assert not validator.is_valid(report)
    for name, old, new, key in [
        ("effect.tsx","enabled,id,subscribe","enabled,subscribe","unresolved"),
        ("deliver.ts","await done","return done","unresolved"),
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
