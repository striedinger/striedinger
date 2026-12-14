import type { QuickJSSyncVariant } from "quickjs-emscripten-core";

import imported from "@jitl/quickjs-wasmfile-release-sync";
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

function namespaceKeys(path: string, modules: unknown): unknown {
  if (!Array.isArray(modules) || modules.length === 0 || modules.length > 9) return null;
  const guest = context();
  using vm = guest.vm;
  for (const item of modules) {
    const entry: unknown = item;
    if (typeof entry !== "object" || !entry || !("id" in entry) || !("source" in entry))
      return null;
    const { id, source } = entry;
    if (
      typeof id !== "string" ||
      typeof source !== "string" ||
      id.includes("\0") ||
      source.includes("\0")
    )
      return null;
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

function dispatch(
  source: unknown,
  name: string,
  methods: readonly string[],
  mode: "own_methods" | "exec_override",
) {
  if (typeof source !== "string" || source.includes("\0")) return null;
  const guest = context();
  using vm = guest.vm;
  using subject = vm.evalCode(source, "subject.mjs", { type: "module" });
  if (subject.error) return null;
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
    if (${mode === "exec_override"}) {
      RegExp.prototype.exec = function exec(value) {
        if (arguments.length !== 1 || value !== "a") throw new TypeError();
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
  using result = vm.callFunction(fn, vm.undefined, receiver);
  if (!result.error || guest.interrupted()) return null;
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
    (mode !== "exec_override" && mode !== "own_methods") ||
    !Array.isArray(methods) ||
    (mode === "exec_override" &&
      (methods.length !== 1 || (methods[0] !== "exec" && methods[0] !== "test"))) ||
    !methods.every((key: unknown): key is string => typeof key === "string")
  )
    throw new TypeError("Invalid dispatch input");
  return sources.map((source: unknown) => dispatch(source, name, methods, mode));
}

function batch(work: unknown) {
  if (Array.isArray(work)) return work.map((pair: unknown) => replay(pair));
  if (typeof work !== "object" || !work) throw new TypeError("Invalid replay");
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
