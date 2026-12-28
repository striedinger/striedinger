import type { QuickJSSyncVariant, QuickJSHandle } from "quickjs-emscripten-core";

import imported from "@jitl/quickjs-wasmfile-release-sync";
import { Buffer as Bytes } from "node:buffer";
import { createHash as realmHash } from "node:crypto";
import { readFileSync as readBinary } from "node:fs";
import { newQuickJSWASMModuleFromVariant, newVariant } from "quickjs-emscripten-core";

function resolveVariant(value: QuickJSSyncVariant | { readonly default: QuickJSSyncVariant }) {
  return "default" in value ? value.default : value;
}

const binary = readBinary(new URL(import.meta.resolve("@jitl/quickjs-wasmfile-release-sync/wasm")));
export const hash = realmHash("sha256").update(binary).digest("hex");
if (hash !== "105c3bed22d457e43e3d1c3c1c6959fda62a8fe06f0fc8a985303c3a2be72232")
  throw new Error("Unknown QuickJS binary");
const engine = await newQuickJSWASMModuleFromVariant(
  newVariant(resolveVariant(imported), { wasmBinary: Uint8Array.from(binary).buffer }),
);

export function context() {
  const vm = engine.newContext();
  vm.runtime.setMemoryLimit(8 * 1024 * 1024);
  vm.runtime.setMaxStackSize(256 * 1024);
  let remaining = 128;
  vm.runtime.setInterruptHandler(() => --remaining <= 0);
  function link(registry: Registry) {
    let missing = false;
    const { world, pool } = registry;
    const refuse = (): never => {
      missing = true;
      throw new Error("Request outside linked graph");
    };
    vm.runtime.setModuleLoader(
      (id) => {
        if (!Object.hasOwn(world.files, id)) return refuse();
        const graph = id === world.root ? (registry.root ?? world) : world;
        return linkedModuleSource(graph, id, pool, registry.audit) ?? refuse();
      },
      (base, specifier) => {
        const graph = base === world.root ? (registry.root ?? world) : world;
        if (
          registry.audit &&
          specifier === "parity:renderer" &&
          graph.audited &&
          Object.hasOwn(graph.audited, base)
        )
          return specifier;
        const edges = world.edges[base];
        if (!edges || !Object.hasOwn(edges, specifier)) return refuse();
        return edges[specifier] ?? refuse();
      },
    );
    return () => missing;
  }

  function clean(get: () => QuickJSHandle) {
    using check = get();
    using ok = vm.callFunction(check, vm.undefined);
    return !ok.error && vm.sameValue(ok.value, vm.true);
  }

  return { vm, link, clean, interrupted: () => remaining <= 0 };
}

const production = [
  ["react", "0b5529981841afa1b58c76ba85c29bb681ff5f07cd8cde6a10b967d3915b8e1c"],
  ["react-dom", "7a05d7f7bb2b02aae84018a88d4815a2181eef48d2cb8172d403eaa2b131eefd"],
  ["react/jsx-runtime", "1e46f15002696985e80c61d47aaa30dabb03c954270a690f5f7dfbbacfa9002b"],
  ["react-dom/server", "a470866a7a27a7f4fa69ef04e9bfdea0514fc9defdcc48bda43516b9ae2dfadd"],
] as const;

export function renderer(bodies: unknown) {
  if (!Array.isArray(bodies) || bodies.length !== production.length)
    throw new TypeError("Missing React packages");
  const modules = production.map(([key, digest], i) => {
    const body: unknown = bodies[i];
    if (typeof body !== "string" || realmHash("sha256").update(body).digest("hex") !== digest)
      throw new TypeError("Unknown React package");
    const id = JSON.stringify(key);
    return `registry[${id}] = {}; (function(exports,require){\n${body}\n})(registry[${id}],resolve);`;
  });
  return `
 const registry=Object.create(null);
 const resolve=id=>registry[id];
 ${modules.join("\n")}
 const react=resolve("react"), jsx=resolve("react/jsx-runtime");
 const markup=resolve("react-dom/server").renderToStaticMarkup, element=react.createElement, parse=JSON.parse;
 const render=(fn,p)=>markup(element(fn,parse(p)));
 export {react,jsx,render};`;
}

type Graph = {
  readonly root: string;
  readonly files: Readonly<Record<string, string>>;
  readonly audited?: Readonly<Record<string, string>>;
  readonly edges: Readonly<Record<string, Readonly<Record<string, string>>>>;
};
type LinkedTrial = {
  readonly worlds: readonly [Graph, Graph];
  readonly name: string;
  readonly props: Readonly<Record<string, unknown>>;
};
type Registry = {
  readonly world: Graph;
  readonly root?: Graph;
  readonly pool: ReadonlyMap<string, string>;
  readonly audit: boolean;
  readonly entryOnly?: boolean;
};

const entrySource = `
 let forbidden=false;
 function deny(){forbidden=true;throw 0}
 export const clean=()=>!forbidden;`;

const auditSource =
  entrySource +
  `
 function trap(target,key){
   if(typeof target[key]==="function")Object.defineProperty(target,key,{value:new Proxy(target[key],{apply:deny,construct:deny})});
 }
 const applyTest=Reflect.apply;
 Object.defineProperty(RegExp.prototype,"test",{value:new Proxy(RegExp.prototype.test,{
   apply(fn,self,args){
     if(args.length===0||typeof args[0]!=="string")deny();
     return applyTest(fn,self,args);
   }
 })});
 trap(Math,"random");
 trap(Function.prototype,"toString");
 for(const fn of [Function, (async()=>{}).constructor, (function*(){}).constructor, (async function*(){}).constructor]){
   trap(fn.prototype,"constructor");
 }
 trap(Date,"now");
 trap(Date.prototype,"constructor");
 for(const name of ["Date","eval","Function","WeakRef","FinalizationRegistry"])trap(globalThis,name);`;

function linkedModuleSource(
  graph: Graph,
  id: string,
  pool: ReadonlyMap<string, string>,
  audit: boolean,
) {
  const files =
    audit && graph.audited && Object.hasOwn(graph.audited, id) ? graph.audited : graph.files;
  return pool.get(files[id] ?? "");
}

function htmlDigest(html: string) {
  return realmHash("sha256").update(html).digest("hex");
}

function linkedPair(prelude: string, pool: ReadonlyMap<string, string>, trial: LinkedTrial) {
  const { worlds, name, props } = trial;
  if (!/^[a-zA-Z_$][a-zA-Z_$0-9]{0,63}$/u.test(name) || worlds[0].root !== worlds[1].root)
    return null;
  const payload = JSON.stringify(props);
  const render = (world: Graph, root: Graph, audit = false, entryOnly = false) => {
    const source = linkedModuleSource(root, root.root, pool, audit);
    if (source === undefined) return null;
    return markup(prelude, source, name, payload, { world, pool, audit, root, entryOnly });
  };
  const [x, y] = worlds;
  let checked: readonly string[] | undefined;
  if (x.audited || y.audited) {
    const left = render(x, x, true, true);
    if (left === null) return null;
    const right = render(x, y, true, true);
    if (
      right === null ||
      left === right ||
      render(y, x, true, true) !== left ||
      render(y, y, true, true) !== right
    )
      return null;
    checked = [left, right];
  }
  const a = render(x, x);
  if (a === null) return null;
  const b = render(x, y);
  if (b === null || a === b || render(x, y, true) !== b || render(x, x, true) !== a) return null;
  const c = render(y, x);
  if (c !== a) return null;
  const d = render(y, y);
  if (d !== b || render(y, y, true) !== b || render(y, x, true) !== a) return null;
  const pair = [a, b];
  if (Bytes.byteLength(JSON.stringify(pair)) > 131072) return null;
  const observations = [pair, [htmlDigest(c), htmlDigest(d)]];
  if (checked) {
    if (checked[0] !== a || checked[1] !== b) return null;
    observations.push(checked.map((html) => htmlDigest(html)));
  }
  return observations;
}

type ComponentTrial = {
  readonly worlds: LinkedTrial["worlds"];
  readonly choices: readonly Pick<LinkedTrial, "name" | "props">[];
};

function renderChoices(prelude: string, pool: ReadonlyMap<string, string>, trial: ComponentTrial) {
  if (trial.choices.length > 6) throw new TypeError("Component input limit exceeded");
  for (const [choice, entry] of trial.choices.entries()) {
    const observations = linkedPair(prelude, pool, {
      worlds: trial.worlds,
      name: entry.name,
      props: entry.props,
    });
    if (observations) {
      const digest = realmHash("sha256").update(JSON.stringify(entry.props)).digest("hex");
      return { choice, observations, props_sha256: digest };
    }
  }
  return null;
}

export function linkedBatch(work: {
  readonly linked: unknown;
  readonly packages: unknown;
  readonly pool: unknown;
}) {
  if (
    !Array.isArray(work.linked) ||
    work.linked.length > 6 ||
    work.pool === null ||
    typeof work.pool !== "object"
  )
    throw new TypeError("Invalid linked input");
  const pool = new Map<string, string>();
  for (const [key, text] of Object.entries(work.pool)) {
    if (
      typeof text !== "string" ||
      text.includes("\0") ||
      realmHash("sha256").update(text).digest("hex") !== key
    )
      throw new TypeError("Unbound module");
    pool.set(key, text);
  }
  if (work.packages === null) return work.linked.map((trial: ExecTrial) => execPair(pool, trial));
  const prelude = renderer(work.packages);
  return work.linked.map((trial: LinkedTrial | ComponentTrial) =>
    "choices" in trial ? renderChoices(prelude, pool, trial) : linkedPair(prelude, pool, trial),
  );
}

interface RecordInput {
  readonly key: string;
}

interface ExecTarget {
  readonly records?: readonly RecordInput[];
  readonly export: string;
  readonly arity: number;
}
interface ExecTrial {
  readonly worlds: readonly [Graph, Graph];
  readonly targets: readonly ExecTarget[];
  readonly callbacks?: readonly CallbackProbe[];
}

interface CallbackProbe {
  readonly method: string;
  readonly names: readonly [string, string];
}

const tokenSource = `
 const define=Object.defineProperty;
 export const off=Object.freeze(Object.create(null)),on=Object.freeze(Object.create(null));
 let reads=0;`;

const getterSource =
  tokenSource +
  `
 const proto=RegExp.prototype;
 const read=Function.call.bind(Object.getOwnPropertyDescriptor(proto,'unicode').get);
 const exec=proto.exec;
 export const record=key=>({[key]:"a"});
 let trace="";
 export const confirms=expected=>reads===expected.length&&trace===expected;
 export function install(prefix){
   define(proto,"exec",{__proto__:null,configurable:true,get(){
     const index=reads++;
     if(index>prefix.length)throw null;
     const flag=read(this);
     if(typeof flag!=="boolean")throw null;
     const bit=flag?"1":"0";
     trace+=bit;
     if(index===prefix.length)throw flag?on:off;
     if(bit!==prefix[index])throw null;
     return exec;
   }});
 }`;

const callbackSource =
  tokenSource +
  `
 const descriptor=Object.getOwnPropertyDescriptor, has=Object.hasOwn, apply=Reflect.apply;
 const proto=Array.prototype;
 export const confirms=()=>reads===1;
 export const argument=[];
 export function install(method,a,b,own){
   const saved=proto[method];
   define(own?argument:proto,method,{__proto__:null,configurable:true,writable:true,value:function(cb){
     if(typeof cb==="function"){
       const d=descriptor(cb,"name");
       if(d && has(d,"value") && (d.value===a || d.value===b)){
         reads++;
         throw d.value===a?off:on;
       }
     }
     return apply(saved,this,arguments);
   }});
 }`;

function tokenCall(
  registry: Registry,
  root: Graph,
  target: ExecTarget,
  text: string | RecordInput,
  prefix: string,
  callback?: CallbackProbe,
) {
  const { world, pool, audit } = registry;
  const source = pool.get(root.files[root.root] ?? "");
  if (source === undefined) return null;
  const guest = context();
  using vm = guest.vm;
  const setup = callback ? callbackSource : getterSource;
  using probe = vm.evalCode(audit ? auditSource + setup : setup, "parity:observer", {
    type: "module",
  });
  if (probe.error) return null;
  using off = vm.getProp(probe.value, "off");
  using on = vm.getProp(probe.value, "on");
  using install = vm.getProp(probe.value, "install");
  using confirms = vm.getProp(probe.value, "confirms");
  const missing = guest.link(registry);
  using subject = vm.evalCode(source, world.root, { type: "module" });
  if (missing() || subject.error || vm.runtime.hasPendingJob()) return null;
  using fn = vm.getProp(subject.value, target.export);
  if (vm.typeof(fn) !== "function") return null;
  function installObserver() {
    if (!callback) {
      using prior = vm.newString(prefix);
      return vm.callFunction(install, vm.undefined, prior);
    }
    using method = vm.newString(callback.method);
    using first = vm.newString(callback.names[0]);
    using second = vm.newString(callback.names[1]);
    return vm.callFunction(
      install,
      vm.undefined,
      method,
      first,
      second,
      text === "own" ? vm.true : vm.false,
    );
  }
  using installed = installObserver();
  if (installed.error) return null;
  using input = callback
    ? vm.getProp(probe.value, "argument")
    : vm.newString(typeof text === "string" ? text : text.key);
  using factory = typeof text === "string" ? undefined : vm.getProp(probe.value, "record");
  using record = factory ? vm.callFunction(factory, vm.undefined, input) : undefined;
  if (record?.error) return null;
  const args = Array.from({ length: target.arity }, () => record?.value ?? input);
  using output = vm.callFunction(fn, vm.undefined, ...args);
  if (!output.error || missing() || vm.runtime.hasPendingJob() || guest.interrupted()) return null;
  const bit = vm.sameValue(output.error, on);
  if (!bit && !vm.sameValue(output.error, off)) return null;
  const trace = prefix + (bit ? "1" : "0");
  using expected = vm.newString(trace);
  using counted = vm.callFunction(confirms, vm.undefined, expected);
  if (counted.error || !vm.sameValue(counted.value, vm.true)) return null;
  if (audit && !guest.clean(() => vm.getProp(probe.value, "clean"))) return null;
  return trace;
}

function tokenInputs(callback: CallbackProbe | undefined, arity: number) {
  if (callback) return arity === 0 ? ["prototype"] : ["own", "prototype"];
  return arity === 0 ? [""] : ["a", ""];
}

function tracePair(
  pool: ReadonlyMap<string, string>,
  [x, y]: readonly [Graph, Graph],
  entry: ExecTarget,
  input: string | RecordInput,
  callback?: CallbackProbe,
) {
  let prefix = "";
  while (prefix.length < 4) {
    const prior = prefix;
    const run = (world: Graph, root: Graph, audit = false) =>
      tokenCall({ world, pool, audit }, root, entry, input, prior, callback);
    const a = run(x, x);
    if (a === null || (callback && a !== "0")) break;
    const b = run(x, y);
    if (b === null) break;
    if (b === a) {
      if (callback) break;
      prefix = a;
      continue;
    }
    const runs = [
      [a, b],
      [run(x, y, true), run(x, x, true)],
      [run(y, x), run(y, y)],
      [run(y, y, true), run(y, x, true)],
    ] as const;
    if (
      !runs.every(
        ([first, second], i) => first === (i % 2 === 1 ? b : a) && second === (i % 2 === 1 ? a : b),
      )
    )
      break;
    return runs;
  }
  return null;
}

function execPair(pool: ReadonlyMap<string, string>, trial: ExecTrial) {
  const [x, y] = trial.worlds;
  const probes = trial.callbacks ?? [undefined];
  if (x.root !== y.root || trial.targets.length > 8 || probes.length > 4) return null;
  for (const [target, entry] of trial.targets.entries()) {
    if (!Number.isSafeInteger(entry.arity) || entry.arity < 0 || entry.arity > 6) return null;
    for (const [index, callback] of probes.entries()) {
      for (const input of tokenInputs(callback, entry.arity)) {
        const runs = tracePair(pool, trial.worlds, entry, input, callback);
        if (!runs) continue;
        return callback
          ? {
              target,
              input,
              runs: runs.map((pair) => pair.map((bit) => callback.names[bit === "1" ? 1 : 0])),
              callback: index,
            }
          : { target, input, runs };
      }
    }
  }
  if (trial.callbacks) return null;
  let remaining = 8;
  for (const [target, entry] of trial.targets.entries()) {
    if (entry.arity !== 1) continue;
    for (const [index, record] of (entry.records ?? []).entries()) {
      if (remaining === 0) return null;
      remaining--;
      const runs = tracePair(pool, trial.worlds, entry, record);
      if (runs) return { target, record: index, input: { [record.key]: "a" }, runs };
    }
  }
  return null;
}

function markup(prelude: string, source: string, name: string, props: string, registry?: Registry) {
  if (source.includes("\0")) return null;
  const guest = context();
  using vm = guest.vm;
  using init = vm.evalCode(
    registry?.audit === true
      ? prelude + (registry.entryOnly === true ? entrySource : auditSource) + "\nexport {deny};"
      : prelude,
    "parity:renderer",
    {
      type: "module",
    },
  );
  if (registry && init.error) throw new Error("Linked renderer failed to initialize");
  if (init.error) return null;
  using react = vm.evalCode(
    registry
      ? "import {react} from 'parity:renderer';export const {useEffect,useRef,useState,useId,useEffectEvent,useSyncExternalStore,use,useTransition,lazy,cloneElement,Suspense,useCallback,createContext,useOptimistic,Fragment,useLayoutEffect}=react;"
      : "import {react} from 'parity:renderer';export const {useEffect,useRef,useState}=react;",
    "react",
    { type: "module" },
  );
  using jsx = vm.evalCode(
    registry
      ? "import {jsx as runtime} from 'parity:renderer';export const {jsx,jsxs,Fragment}=runtime;"
      : "import {jsx as runtime} from 'parity:renderer';export const {jsx,jsxs}=runtime;",
    "react/jsx-runtime",
    { type: "module" },
  );
  if (react.error || jsx.error) return null;
  using invoke = vm.getProp(init.value, "render");
  const missing = registry ? guest.link(registry) : () => false;
  using subject = vm.evalCode(source, registry?.world.root ?? "subject.mjs", { type: "module" });
  if (missing() || subject.error || vm.runtime.hasPendingJob()) return null;
  using fn = vm.getProp(subject.value, name);
  if (vm.typeof(fn) !== "function") return null;
  using input = vm.newString(props);
  using output = vm.callFunction(invoke, vm.undefined, fn, input);
  if (
    missing() ||
    output.error ||
    guest.interrupted() ||
    vm.runtime.hasPendingJob() ||
    vm.typeof(output.value) !== "string"
  )
    return null;
  if (registry?.audit === true && !guest.clean(() => vm.getProp(init.value, "clean"))) return null;
  const html = vm.getString(output.value);
  const bytes = Bytes.byteLength(html);
  if (bytes > (registry ? 32768 : 8192) || html.includes("\0")) return null;
  using roundTrip = vm.newString(html);
  if (vm.sameValue(output.value, roundTrip)) return html;
  if (!registry || bytes + 3 > 32768) return null;
  const withBom = "\uFEFF" + html;
  using restored = vm.newString(withBom);
  return vm.sameValue(output.value, restored) ? withBom : null;
}

export function renderPair(prelude: string, job: unknown) {
  if (
    typeof job !== "object" ||
    !job ||
    !("sources" in job) ||
    !("props" in job) ||
    !("name" in job)
  )
    throw new TypeError("Missing render input");
  const { sources, props, name } = job;
  if (
    !Array.isArray(sources) ||
    sources.length !== 2 ||
    typeof sources[0] !== "string" ||
    typeof sources[1] !== "string" ||
    typeof name !== "string" ||
    !/^[A-Za-z_$][A-Za-z_$0-9]{0,63}$/u.test(name) ||
    props === null ||
    typeof props !== "object" ||
    Array.isArray(props)
  )
    throw new TypeError("Invalid render input");
  const input = JSON.stringify(props);
  const run = (s: string) => markup(prelude, s, name, input);
  const left = run(sources[0]);
  if (left === null) return null;
  const right = run(sources[1]);
  if (right === null || left === right) return null;
  if (right !== run(sources[1]) || left !== run(sources[0])) return null;
  return [left, right];
}
