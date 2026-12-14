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

function matches(source: string, name: string, argument: string, expected: string): boolean {
  if (source.includes("\0") || !/^[A-Za-z_$][\w$]*$/u.test(name)) return false;
  using vm = engine.newContext();
  vm.runtime.setMemoryLimit(8 * 1024 * 1024);
  vm.runtime.setMaxStackSize(256 * 1024);
  let remaining = 128;
  vm.runtime.setInterruptHandler(() => --remaining <= 0);
  using input = vm.evalCode(argument, "input.js", { type: "global" });
  using output = vm.evalCode(expected, "expected.js", { type: "global" });
  if (input.error || output.error) return false;
  using subject = vm.evalCode(source, "subject.mjs", { type: "module" });
  if (subject.error) return false;
  using fn = vm.getProp(subject.value, name);
  if (vm.typeof(fn) !== "function") return false;
  using observed = vm.callFunction(fn, vm.undefined, input.value);
  return !observed.error && remaining > 0 && vm.sameValue(observed.value, output.value);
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

const work: unknown = JSON.parse(readFileSync(0, "utf8"));
if (!Array.isArray(work)) throw new TypeError("Invalid batch");
process.stdout.write(
  JSON.stringify({
    node: process.version,
    wasm_sha256: hash,
    results: work.map((pair: unknown) => replay(pair)),
  }),
);
