import type { QuickJSSyncVariant } from "quickjs-emscripten-core";

import imported from "@jitl/quickjs-wasmfile-release-sync";
import { Buffer } from "node:buffer";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { newQuickJSWASMModuleFromVariant, newVariant } from "quickjs-emscripten-core";

function resolveVariant(value: QuickJSSyncVariant | { readonly default: QuickJSSyncVariant }) {
  return "default" in value ? value.default : value;
}

const binary = readFileSync(
  new URL(import.meta.resolve("@jitl/quickjs-wasmfile-release-sync/wasm")),
);
const hash = createHash("sha256").update(binary).digest("hex");
if (hash !== "105c3bed22d457e43e3d1c3c1c6959fda62a8fe06f0fc8a985303c3a2be72232")
  throw new Error("Unknown QuickJS binary");
const engine = await newQuickJSWASMModuleFromVariant(
  newVariant(resolveVariant(imported), { wasmBinary: Uint8Array.from(binary).buffer }),
);

function literal(value: unknown): string {
  if (typeof value === "object" && value !== null && "kind" in value) {
    if (value.kind === "undefined") return "void 0";
    if (value.kind === "null") return "null";
    if ("payload" in value) {
      if (value.kind === "number" && value.payload === "7ff8000000000000") return "NaN";
      if (
        (value.kind === "string" && typeof value.payload === "string") ||
        (value.kind === "boolean" && typeof value.payload === "boolean")
      )
        return JSON.stringify(value.payload);
      if (
        value.kind === "string_record" &&
        typeof value.payload === "object" &&
        value.payload !== null &&
        !Array.isArray(value.payload) &&
        Object.values(value.payload).every((field: unknown) => typeof field === "string")
      ) {
        return `Object.freeze(Object.assign(Object.create(null),JSON.parse(${JSON.stringify(JSON.stringify(value.payload))})))`;
      }
    }
  }
  throw new TypeError("Invalid replay value");
}

function context() {
  const vm = engine.newContext();
  vm.runtime.setMemoryLimit(8 * 1024 * 1024);
  vm.runtime.setMaxStackSize(256 * 1024);
  let remaining = 128;
  vm.runtime.setInterruptHandler(() => --remaining <= 0);
  return { vm, interrupted: () => remaining <= 0 };
}

function matches(source: string, name: string, argument: string, expected: string): boolean {
  if (source.includes("\0") || !/^[A-Za-z_$][\w$]*$/u.test(name)) return false;
  const guest = context();
  using vm = guest.vm;
  using input = vm.evalCode(argument, "input.js", { type: "global" });
  using output = vm.evalCode(expected, "expected.js", { type: "global" });
  if (input.error || output.error) return false;
  using subject = vm.evalCode(source, "subject.mjs", { type: "module" });
  if (subject.error) return false;
  using fn = vm.getProp(subject.value, name);
  if (vm.typeof(fn) !== "function") return false;
  using observed = vm.callFunction(fn, vm.undefined, input.value);
  return !observed.error && !guest.interrupted() && vm.sameValue(observed.value, output.value);
}

function replay(pair: unknown) {
  if (
    typeof pair !== "object" ||
    pair === null ||
    !("sources" in pair) ||
    !("trials" in pair) ||
    !Array.isArray(pair.sources) ||
    !Array.isArray(pair.trials)
  )
    throw new TypeError("Invalid module pair");
  const before: unknown = pair.sources[0];
  const after: unknown = pair.sources[1];
  if (typeof before !== "string" || typeof after !== "string")
    throw new TypeError("Missing module");
  return pair.trials.map((trial: unknown) => {
    if (
      typeof trial !== "object" ||
      trial === null ||
      !("name" in trial) ||
      typeof trial.name !== "string" ||
      !("witness" in trial)
    )
      throw new TypeError("Invalid replay");
    const { witness } = trial;
    if (
      typeof witness !== "object" ||
      witness === null ||
      !("inputs" in witness) ||
      !Array.isArray(witness.inputs) ||
      witness.inputs.length !== 1 ||
      !("original" in witness) ||
      !("candidate" in witness)
    )
      throw new TypeError("Invalid counterexample");
    const argument = literal(witness.inputs[0]);
    return (
      matches(before, trial.name, argument, literal(witness.original)) &&
      matches(after, trial.name, argument, literal(witness.candidate))
    );
  });
}

const channel = `element => {
  const props = element?.props;
  if (element?.type !== "script" || props?.type !== "application/ld+json") return null;
  const raw = Object.hasOwn(props, "dangerouslySetInnerHTML");
  const child = Object.hasOwn(props, "children");
  if (raw === child) return null;
  if (child) return props.children === "{}" ? "children" : null;
  return props.dangerouslySetInnerHTML?.__html === "{}" ? "raw" : null;
}`;

function observe(source: unknown, name: string, prop: string, runtime: string) {
  if (typeof source !== "string" || source.includes("\0")) return null;
  const guest = context();
  using vm = guest.vm;
  using react = vm.evalCode(
    `const exports=Object.create(null);\n${runtime}\nexport const jsx=exports.jsx;`,
    "react/jsx-runtime",
    { type: "module" },
  );
  using project = vm.evalCode(channel, "project.js", { type: "global" });
  using input = vm.evalCode(`({[${JSON.stringify(prop)}]: {}})`, "input.js", { type: "global" });
  if (react.error || project.error || input.error) return null;
  using subject = vm.evalCode(source, "subject.mjs", { type: "module" });
  if (subject.error) return null;
  using fn = vm.getProp(subject.value, name);
  if (vm.typeof(fn) !== "function") return null;
  using element = vm.callFunction(fn, vm.undefined, input.value);
  if (element.error) return null;
  using result = vm.callFunction(project.value, vm.undefined, element.value);
  if (result.error || guest.interrupted() || vm.typeof(result.value) !== "string") return null;
  return vm.getString(result.value);
}

function moduleSource(entry: unknown) {
  if (typeof entry !== "object" || !entry || !("id" in entry) || !("source" in entry)) return null;
  const { id, source } = entry;
  if (
    typeof id !== "string" ||
    typeof source !== "string" ||
    id.includes("\0") ||
    source.includes("\0")
  )
    return null;
  return { id, source };
}

function namespaceKeys(path: string, modules: unknown): unknown {
  if (!Array.isArray(modules) || modules.length === 0 || modules.length > 9) return null;
  const guest = context();
  using vm = guest.vm;
  for (const item of modules) {
    const entry = moduleSource(item);
    if (entry === null) return null;
    const { id, source } = entry;
    using loaded = vm.evalCode(source, id, { type: "module" });
    if (loaded.error) return null;
  }
  const observer = `import * as ns from ${JSON.stringify("./" + path)}; export const keys = JSON.stringify(Object.keys(ns));`;
  using observation = vm.evalCode(observer, "parity-observer", { type: "module" });
  if (observation.error || guest.interrupted()) return null;
  using keys = vm.getProp(observation.value, "keys");
  if (vm.typeof(keys) !== "string") return null;
  return JSON.parse(vm.getString(keys));
}

function namespaces(pair: unknown) {
  if (typeof pair !== "object" || !pair || !("path" in pair) || !("sides" in pair))
    throw new TypeError("Missing namespace pair");
  const { path, sides } = pair;
  if (typeof path !== "string" || !Array.isArray(sides) || sides.length !== 2)
    throw new TypeError("Invalid namespace pair");
  return sides.map((modules: unknown) => namespaceKeys(path, modules));
}

const getters = ["test", "exec", "symbol_match", "symbol_replace", "symbol_search", "symbol_split"];
interface LinkedCall {
  readonly getter?: string | undefined;
  readonly path: string;
  readonly dependencies: readonly unknown[];
  readonly argument: "a" | "A";
  readonly arity: number;
}

function dispatch(
  source: unknown,
  name: string,
  methods: readonly string[],
  mode: "own_methods" | "exec_override" | "regexp_get",
  linked?: LinkedCall,
) {
  if (typeof source !== "string" || source.includes("\0")) return null;
  const guest = context();
  using vm = guest.vm;
  for (const dep of linked?.dependencies ?? []) {
    const entry = moduleSource(dep);
    if (entry === null) return null;
    using loaded = vm.evalCode(entry.source, entry.id, { type: "module" });
    if (loaded.error || vm.runtime.hasPendingJob()) return null;
  }
  using subject = vm.evalCode(source, linked?.path ?? "subject.mjs", { type: "module" });
  if (subject.error || vm.runtime.hasPendingJob()) return null;
  using fn = vm.getProp(subject.value, name);
  if (vm.typeof(fn) !== "function") return null;
  const fixture = `(() => {
    "use strict";
    const read = Function.call.bind(Object.getOwnPropertyDescriptor(RegExp.prototype, "unicode").get);
    const tokens = [Object.freeze(Object.create(null)), Object.freeze(Object.create(null))];
    function distinguish(pattern) {
      const unicode = read(pattern);
      if (typeof unicode !== "boolean") throw new TypeError();
      throw tokens[unicode ? 1 : 0];
    }
    const property = ${JSON.stringify(linked?.getter ?? null)};
    if (property !== null) {
      const key = {test:"test", exec:"exec", symbol_match:Symbol.match, symbol_replace:Symbol.replace,
                   symbol_search:Symbol.search, symbol_split:Symbol.split}[property];
      Object.defineProperty(RegExp.prototype, key, {configurable:true, get(){distinguish(this)}});
      return ["a", ...tokens];
    }
    if (${mode === "exec_override"}) {
      RegExp.prototype.exec = function exec(value) {
        if (arguments.length !== 1 || value !== ${JSON.stringify(linked?.argument ?? "a")}) throw new TypeError();
        distinguish(this);
      };
      return ["a", ...tokens];
    }
    const receiver = Object.create(null);
    function observe(...args) {
      if (!args.length) return this;
      distinguish(args[0]);
    }
    for (const name of ${JSON.stringify(methods)}) receiver[name] = observe;
    return [Object.freeze(receiver), ...tokens];
  })()`;
  using input = vm.evalCode(fixture, "receiver.js", { type: "global" });
  if (input.error) return null;
  using receiver = vm.getProp(input.value, 0);
  using off = vm.getProp(input.value, 1);
  using on = vm.getProp(input.value, 2);
  const args = Array.from({ length: linked?.arity ?? 1 }, () => receiver);
  using result = vm.callFunction(fn, vm.undefined, ...args);
  if (!result.error || guest.interrupted() || vm.runtime.hasPendingJob()) return null;
  if (vm.sameValue(result.error, off)) return false;
  return vm.sameValue(result.error, on) ? true : null;
}

function dispatchPair(pair: unknown) {
  if (
    typeof pair !== "object" ||
    !pair ||
    !("sources" in pair) ||
    !("name" in pair) ||
    !("mode" in pair) ||
    !("methods" in pair)
  )
    throw new TypeError("Missing dispatch input");
  const { sources, name, methods, mode } = pair;
  if (
    !Array.isArray(sources) ||
    sources.length !== 2 ||
    typeof name !== "string" ||
    name.includes("\0") ||
    (mode !== "exec_override" && mode !== "own_methods" && mode !== "regexp_get") ||
    !Array.isArray(methods) ||
    (mode === "regexp_get" && methods.length !== 0) ||
    (mode === "exec_override" &&
      (methods.length !== 1 || (methods[0] !== "exec" && methods[0] !== "test"))) ||
    !methods.every((key: unknown): key is string => typeof key === "string")
  )
    throw new TypeError("Invalid dispatch input");
  let linked: LinkedCall | undefined;
  if ("linked" in pair) {
    const plan = pair.linked;
    if (
      typeof plan !== "object" ||
      plan === null ||
      (mode !== "exec_override" && mode !== "regexp_get") ||
      !("dependencies" in plan) ||
      !Array.isArray(plan.dependencies) ||
      plan.dependencies.length > 8 ||
      !("path" in plan) ||
      typeof plan.path !== "string" ||
      plan.path.includes("\0") ||
      !("arity" in plan) ||
      typeof plan.arity !== "number" ||
      !Number.isInteger(plan.arity) ||
      plan.arity < (mode === "regexp_get" ? 0 : 1) ||
      plan.arity > 8
    )
      throw new TypeError("Invalid linked call");
    const getter = "getter" in plan ? plan.getter : undefined;
    const argument = "argument" in plan ? plan.argument : undefined;
    if (mode === "regexp_get") {
      if (typeof getter !== "string" || !getters.includes(getter) || argument !== undefined)
        throw new TypeError("Invalid RegExp getter");
    } else if (getter !== undefined || (argument !== "a" && argument !== "A"))
      throw new TypeError("Invalid exec argument");
    linked = {
      getter: typeof getter === "string" ? getter : undefined,
      dependencies: plan.dependencies,
      path: plan.path,
      argument: argument === "A" ? "A" : "a",
      arity: plan.arity,
    };
  }
  if (mode === "regexp_get" && !linked) throw new TypeError("Missing RegExp getter");
  return sources.map((source: unknown) => dispatch(source, name, methods, mode, linked));
}

const captureProjection = `(match) => {
  if (match === null) return JSON.stringify({kind:"null"});
  const own = (obj, key) => {
    const descriptor = Object.getOwnPropertyDescriptor(obj, key);
    if (!descriptor || !("value" in descriptor)) throw new TypeError();
    return descriptor.value;
  };
  function units(text) {
    if (typeof text !== "string" || text.length > 64) throw new TypeError();
    const result = [];
    for (let i = 0; i < text.length; ++i) result.push(text.charCodeAt(i));
    return result;
  }
  const value = x => x === undefined ? {kind:"undefined"} : {kind:"string",units:units(x)};
  if (!Array.isArray(match) || match.length < 1 || match.length > 17) throw new TypeError();
  const index = own(match,"index");
  const input = units(own(match,"input"));
  const values = [];
  for (let i = 0; i < match.length; ++i) values.push(value(own(match,i)));
  const groups = [];
  const named = own(match,"groups");
  if (named !== undefined) {
    if (Object.getPrototypeOf(named) !== null) throw new TypeError();
    for (const name of Object.keys(named)) groups.push({name,value:value(own(named,name))});
    if (!groups.length) throw new TypeError();
  }
  return JSON.stringify({kind:"match",index,input,values,groups});
}`;

function codeUnits(text: string) {
  const bytes = Buffer.from(text, "utf16le");
  return Array.from({ length: text.length }, (_, i) => bytes.readUInt16LE(2 * i));
}

function captureValue(value: string | undefined) {
  if (value === undefined) return { kind: "undefined" };
  return { kind: "string", units: codeUnits(value) };
}

function predict(pattern: (input: string) => RegExpExecArray | null, text: string) {
  const result = pattern(text);
  if (!result) return { kind: "null" };
  if (result.length > 17) return null;
  const groups = [];
  for (const [name, value] of Object.entries(result.groups ?? {})) {
    if (!/^[a-zA-Z_$][a-zA-Z_$0-9]{0,63}$/u.test(name)) return null;
    groups.push({ name, value: captureValue(value) });
  }
  return {
    kind: "match",
    index: result.index,
    input: codeUnits(result.input),
    values: Array.from(result, captureValue),
    groups,
  };
}

function captureMatches(
  source: unknown,
  name: string,
  input: readonly number[],
  prediction: string,
) {
  if (typeof source !== "string" || source.includes("\0")) return false;
  const guest = context();
  using vm = guest.vm;
  using project = vm.evalCode(captureProjection, "captures.js", { type: "global" });
  using text = vm.evalCode(`String.fromCharCode(...${JSON.stringify(input)})`, "text.js", {
    type: "global",
  });
  if (project.error || text.error) return false;
  using subject = vm.evalCode(source, "subject.mjs", { type: "module" });
  if (subject.error) return false;
  using fn = vm.getProp(subject.value, name);
  if (vm.typeof(fn) !== "function") return false;
  using match = vm.callFunction(fn, vm.undefined, text.value);
  if (match.error) return false;
  using observed = vm.callFunction(project.value, vm.undefined, match.value);
  using expected = vm.newString(prediction);
  return !observed.error && !guest.interrupted() && vm.sameValue(observed.value, expected);
}

function capturePattern(site: unknown) {
  if (
    typeof site !== "object" ||
    !site ||
    !("text" in site) ||
    !("flags" in site) ||
    typeof site.text !== "string" ||
    site.text.length > 128 ||
    typeof site.flags !== "string" ||
    !/^[gimsuy]*$/u.test(site.flags)
  )
    throw new TypeError("Invalid capture site");
  const re = new RegExp(site.text, site.flags);
  return (input: string) => {
    re.lastIndex = 0;
    return re.exec(input);
  };
}

function isUnits(input: unknown): input is number[] {
  return (
    Array.isArray(input) &&
    input.length <= 64 &&
    input.every(
      (v: unknown) => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 65535,
    )
  );
}

function capturePair(pair: unknown) {
  if (
    typeof pair !== "object" ||
    !pair ||
    !("sources" in pair) ||
    !("name" in pair) ||
    !("inputs" in pair) ||
    !("sites" in pair)
  )
    throw new TypeError("Missing capture inputs");
  const { sources, name, inputs, sites } = pair;
  if (
    !Array.isArray(sources) ||
    sources.length !== 2 ||
    typeof name !== "string" ||
    !/^[a-zA-Z_$][a-zA-Z_$0-9]*$/u.test(name) ||
    !Array.isArray(inputs) ||
    inputs.length > 64 ||
    !Array.isArray(sites) ||
    sites.length !== 2
  )
    throw new TypeError("Invalid capture inputs");
  const first = capturePattern(sites[0]);
  const second = capturePattern(sites[1]);
  for (const input of inputs) {
    if (!isUnits(input)) throw new TypeError("Invalid UTF-16 input");
    const text = String.fromCodePoint(...input);
    const original = predict(first, text);
    const candidate = predict(second, text);
    if (original === null || candidate === null) return null;
    const before = JSON.stringify(original);
    const after = JSON.stringify(candidate);
    if (before === after) continue;
    if (
      !captureMatches(sources[0], name, input, before) ||
      !captureMatches(sources[1], name, input, after)
    )
      return null;
    return { input, original, candidate };
  }
  return null;
}

const iterationHost = `(allocate, elapsed, expected) => {
  "use strict";
  let allocations = 0;
  let invalid = false;
  let reads = 0;
  let timer;
  let fired = false;
  if (expected) {
    const deny = () => { invalid = true; throw new Error(); };
    globalThis.Intl = Object.freeze({Segmenter: class {
      constructor(locale, options) {
        if (++allocations > expected || locale !== undefined || options.granularity !== "word") deny();
        return new Proxy(allocate(), {get:deny,set:deny,has:deny,getPrototypeOf:deny,ownKeys:deny});
      }
    }});
  }
  globalThis.performance = Object.freeze({now(){return reads++ === 0 ? 0 : elapsed}});
  globalThis.setTimeout = (fn, ms) => {
    if (timer || fired || ms !== 0 || typeof fn !== "function") throw new Error();
    timer = fn;
    return 1;
  };
  const log = [];
  const observer = Symbol();
  const abort = Symbol();
  let cancelled = false;
  let settled = false;
  function invoke(fn, plan) {
    const input = JSON.parse(plan);
    const args = Array.from({length:input.arity});
    const source = input.sequence === "items" ? [1] : {numPages:1};
    args[input.source_parameter] = source;
    function record(value) {
      if (arguments.length !== 1 || value !== 1) throw new Error();
      log.push("call(1)");
      throw observer;
    }
    if (input.callback_parameter === null) source.getPage = record;
    else args[input.callback_parameter] = record;
    const guarded = input.signal_parameter !== null;
    if (guarded) args[input.signal_parameter] = Object.freeze({
      throwIfAborted(){if (cancelled) throw abort}
    });
    const pending = fn(...args);
    log.push("returned");
    if (guarded) {
      cancelled = true;
      log.push("abort");
    }
    Promise.prototype.then.call(pending, () => {invalid=true}, reason => {
      if (reason === observer) log.push("observer_rejection");
      else if (reason === abort && guarded) log.push("abort_rejection");
      else invalid = true;
      settled = true;
    });
  }
  function flush() {
    if (!timer) return;
    fired = true;
    const fn = timer;
    timer = undefined;
    fn();
  }
  function finish(deferred) {
    if (invalid || !settled || timer || allocations !== expected ||
        reads !== (deferred ? 2 : 0) || fired !== (deferred && elapsed === 16)) return null;
    return JSON.stringify(log);
  }
  return {invoke,flush,finish};
}`;

function iterationCall(
  modules: readonly unknown[],
  name: string,
  plan: string,
  elapsed: number,
  deferred: boolean,
) {
  const guest = context();
  using vm = guest.vm;
  const sources = modules.map((item: unknown) => {
    if (
      item === null ||
      typeof item !== "object" ||
      !("id" in item) ||
      !("source" in item) ||
      !("segmenters" in item) ||
      typeof item.id !== "string" ||
      typeof item.source !== "string" ||
      item.id.includes("\0") ||
      item.source.includes("\0") ||
      typeof item.segmenters !== "number" ||
      !Number.isSafeInteger(item.segmenters) ||
      item.segmenters < 0
    )
      throw new TypeError("Invalid replay module");
    return { id: item.id, source: item.source, count: item.segmenters };
  });
  const expected = sources.reduce((n, m: { readonly count: number }) => n + m.count, 0);
  if (expected > 8) return null;
  const segments: Intl.Segmenter[] = [];
  using allocate = vm.newFunction("allocate", () => {
    if (segments.length >= expected) return vm.undefined;
    segments.push(new Intl.Segmenter(undefined, { granularity: "word" }));
    return vm.newObject();
  });
  using setup = vm.evalCode(iterationHost, "host.js", { type: "global" });
  using time = vm.newNumber(elapsed);
  using count = vm.newNumber(expected);
  if (setup.error) return null;
  using host = vm.callFunction(setup.value, vm.undefined, allocate, time, count);
  if (host.error) return null;
  const root = sources.pop();
  if (!root) return null;
  for (const leaf of sources) {
    using linked = vm.evalCode(leaf.source, leaf.id, { type: "module" });
    if (linked.error) return null;
  }
  using entry = vm.evalCode(root.source, root.id, { type: "module" });
  if (entry.error || vm.runtime.hasPendingJob() || segments.length !== expected) return null;
  using fn = vm.getProp(entry.value, name);
  if (vm.typeof(fn) !== "function") return null;
  using invoke = vm.getProp(host.value, "invoke");
  using input = vm.newString(plan);
  using result = vm.callFunction(invoke, vm.undefined, fn, input);
  if (result.error) return null;
  using first = vm.runtime.executePendingJobs(64);
  if (first.error || vm.runtime.hasPendingJob()) return null;
  using flush = vm.getProp(host.value, "flush");
  using tick = vm.callFunction(flush, vm.undefined);
  if (tick.error) return null;
  using rest = vm.runtime.executePendingJobs(64);
  if (rest.error || vm.runtime.hasPendingJob() || guest.interrupted()) return null;
  using finish = vm.getProp(host.value, "finish");
  using trace = vm.callFunction(finish, vm.undefined, deferred ? vm.true : vm.false);
  if (trace.error || guest.interrupted() || vm.typeof(trace.value) !== "string") return null;
  return JSON.parse(vm.getString(trace.value)) as unknown;
}

function iterationPair(pair: unknown) {
  if (
    typeof pair !== "object" ||
    !pair ||
    !("graphs" in pair) ||
    !("sites" in pair) ||
    !Array.isArray(pair.graphs) ||
    pair.graphs.length !== 3 ||
    !Array.isArray(pair.sites) ||
    pair.sites.length > 64
  )
    throw new TypeError("Invalid iteration pair");
  const { graphs, sites } = pair;
  return sites.map((site: unknown) => {
    if (
      site === null ||
      typeof site !== "object" ||
      !("export" in site) ||
      !("input" in site) ||
      typeof site.export !== "string" ||
      !/^[a-zA-Z_$][a-zA-Z_$0-9]*$/u.test(site.export)
    )
      throw new TypeError("Invalid iteration export");
    const name = site.export;
    const plan = JSON.stringify(site.input);
    return graphs.map((modules: unknown, i) => {
      if (!Array.isArray(modules) || modules.length > 9)
        throw new TypeError("Invalid dependencies");
      return [0, 16].map((elapsed) => iterationCall(modules, name, plan, elapsed, i === 1));
    });
  });
}

const production = [
  ["react", "0b5529981841afa1b58c76ba85c29bb681ff5f07cd8cde6a10b967d3915b8e1c"],
  ["react-dom", "7a05d7f7bb2b02aae84018a88d4815a2181eef48d2cb8172d403eaa2b131eefd"],
  ["react/jsx-runtime", "1e46f15002696985e80c61d47aaa30dabb03c954270a690f5f7dfbbacfa9002b"],
  ["react-dom/server", "a470866a7a27a7f4fa69ef04e9bfdea0514fc9defdcc48bda43516b9ae2dfadd"],
] as const;

function renderer(bodies: unknown) {
  if (!Array.isArray(bodies) || bodies.length !== production.length)
    throw new TypeError("Missing React packages");
  const modules = production.map(([key, digest], i) => {
    const body: unknown = bodies[i];
    if (typeof body !== "string" || createHash("sha256").update(body).digest("hex") !== digest)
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
  root: string;
  files: Record<string, string>;
  edges: Record<string, Record<string, string>>;
};
type LinkedTrial = { worlds: [Graph, Graph]; name: string; props: Record<string, unknown> };
type Registry = { world: Graph; pool: Map<string, string>; audit: boolean };

const auditSource = `
 let forbidden=false;
 function deny(){forbidden=true;throw 0}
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
 for(const name of ["Date","eval","Function","WeakRef","FinalizationRegistry"])trap(globalThis,name);
 export const clean=()=>!forbidden;`;

function linkedPair(prelude: string, pool: Map<string, string>, trial: LinkedTrial) {
  const { worlds, name, props } = trial;
  if (!/^[a-zA-Z_$][a-zA-Z_$0-9]{0,63}$/u.test(name) || worlds[0].root !== worlds[1].root)
    return null;
  const payload = JSON.stringify(props);
  const render = (world: Graph, root: Graph, audit = false) => {
    const source = pool.get(root.files[root.root] ?? "");
    if (source === undefined) return null;
    return markup(prelude, source, name, payload, { world, pool, audit });
  };
  const [x, y] = worlds;
  const a = render(x, x);
  if (a === null) return null;
  const b = render(x, y);
  if (b === null || a === b || render(x, y, true) !== b || render(x, x, true) !== a) return null;
  if (
    render(y, x) !== a ||
    render(y, y) !== b ||
    render(y, y, true) !== b ||
    render(y, x, true) !== a
  )
    return null;
  return [
    [a, b],
    [a, b],
  ];
}

function linkedBatch(work: { linked: unknown; packages: unknown; pool: unknown }) {
  if (
    !Array.isArray(work.linked) ||
    work.linked.length > 6 ||
    !work.pool ||
    typeof work.pool !== "object"
  )
    throw new TypeError("Invalid linked input");
  const pool = new Map<string, string>();
  for (const [key, text] of Object.entries(work.pool)) {
    if (
      typeof text !== "string" ||
      text.includes("\0") ||
      createHash("sha256").update(text).digest("hex") !== key
    )
      throw new TypeError("Unbound module");
    pool.set(key, text);
  }
  const prelude = renderer(work.packages);
  return work.linked.map((trial: LinkedTrial) => linkedPair(prelude, pool, trial));
}

function markup(prelude: string, source: string, name: string, props: string, registry?: Registry) {
  if (source.includes("\0")) return null;
  const guest = context();
  using vm = guest.vm;
  using init = vm.evalCode(registry?.audit ? prelude + auditSource : prelude, "parity:renderer", {
    type: "module",
  });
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
  let missing = false;
  if (registry) {
    const { world, pool } = registry;
    const refuse = (): never => {
      missing = true;
      throw new Error("Request outside linked graph");
    };
    vm.runtime.setModuleLoader(
      (id) => {
        if (!Object.hasOwn(world.files, id)) return refuse();
        return pool.get(world.files[id] ?? "") ?? refuse();
      },
      (base, specifier) => {
        const edges = world.edges[base];
        if (!edges || !Object.hasOwn(edges, specifier)) return refuse();
        return edges[specifier] ?? refuse();
      },
    );
  }
  using subject = vm.evalCode(source, registry?.world.root ?? "subject.mjs", { type: "module" });
  if (missing || subject.error || vm.runtime.hasPendingJob()) return null;
  using fn = vm.getProp(subject.value, name);
  if (vm.typeof(fn) !== "function") return null;
  using input = vm.newString(props);
  using output = vm.callFunction(invoke, vm.undefined, fn, input);
  if (
    missing ||
    output.error ||
    guest.interrupted() ||
    vm.runtime.hasPendingJob() ||
    vm.typeof(output.value) !== "string"
  )
    return null;
  if (registry?.audit) {
    using clean = vm.getProp(init.value, "clean");
    using ok = vm.callFunction(clean, vm.undefined);
    if (ok.error || !vm.sameValue(ok.value, vm.true)) return null;
  }
  const html = vm.getString(output.value);
  if (Buffer.byteLength(html) > 8192 || html.includes("\0")) return null;
  using roundTrip = vm.newString(html);
  return vm.sameValue(output.value, roundTrip) ? html : null;
}

function renderPair(prelude: string, job: unknown) {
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
    !props ||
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

function batch(work: unknown) {
  if (Array.isArray(work)) return work.map((pair: unknown) => replay(pair));
  if (typeof work !== "object" || !work) throw new TypeError("Invalid replay");
  if ("linked" in work && "pool" in work && "packages" in work) return linkedBatch(work);
  if ("renders" in work) {
    if (!("packages" in work) || !Array.isArray(work.renders) || work.renders.length > 16)
      throw new TypeError("Invalid render batch");
    const prelude = renderer(work.packages);
    return work.renders.map((job: unknown) => renderPair(prelude, job));
  }
  if ("iterations" in work && Array.isArray(work.iterations))
    return work.iterations.map(iterationPair);
  if ("captures" in work && Array.isArray(work.captures)) return work.captures.map(capturePair);
  if ("dispatch" in work && Array.isArray(work.dispatch)) return work.dispatch.map(dispatchPair);
  if ("namespaces" in work && Array.isArray(work.namespaces))
    return work.namespaces.map(namespaces);
  if (!("runtime" in work) || !("pairs" in work)) throw new TypeError("Invalid batch");
  const { runtime, pairs } = work;
  if (
    typeof runtime !== "string" ||
    !Array.isArray(pairs) ||
    createHash("sha256").update(runtime).digest("hex") !==
      "1e46f15002696985e80c61d47aaa30dabb03c954270a690f5f7dfbbacfa9002b"
  )
    throw new TypeError("Unknown JSX runtime");
  return pairs.map((pair: unknown) => {
    if (
      typeof pair !== "object" ||
      !pair ||
      !("sources" in pair) ||
      !("name" in pair) ||
      !("prop" in pair)
    )
      throw new TypeError("Missing JSX trial");
    const { sources, name, prop } = pair;
    if (
      !Array.isArray(sources) ||
      typeof name !== "string" ||
      typeof prop !== "string" ||
      name.includes("\0")
    )
      throw new TypeError("Invalid JSX trial");
    return sources.map((source: unknown) => observe(source, name, prop, runtime));
  });
}

const work: unknown = JSON.parse(readFileSync(0, "utf8"));
process.stdout.write(
  JSON.stringify({ node: process.version, wasm_sha256: hash, results: batch(work) }),
);
