import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { relative, resolve } from "node:path";
import {
  isArrayBindingPattern,
  isBindingElement,
  isIdentifier,
  isVariableDeclaration,
  NodeFlags,
  type Identifier,
  type Node,
} from "typescript/unstable/ast";
import { API, SignatureKind, TypeFlags, type Checker, type Type } from "typescript/unstable/sync";

function payload(checker: Readonly<Checker>, value: Type): string | undefined {
  const type = checker.getNonNullableType(value);
  if (!type) return undefined;
  if (type.isUnionType()) {
    const options = new Set(type.getTypes().map((part) => payload(checker, part)));
    return options.size === 1 ? options.values().next().value : undefined;
  }
  if (type.flags & TypeFlags.StringLike) return "string";
  if (type.flags & TypeFlags.NumberLike) return "number";
  if (type.flags & TypeFlags.BigIntLike) return "bigint";
  if (type.flags & TypeFlags.BooleanLike) return "boolean";
  if (
    !(type.flags & TypeFlags.Object) ||
    checker.getSignaturesOfType(type, SignatureKind.Call).length > 0
  )
    return undefined;
  if (checker.isArrayType(type) || checker.isTupleType(type)) return "array";
  switch (type.getSymbol()?.name ?? "") {
    case "Promise":
      return "promise";
    case "Map":
    case "ReadonlyMap":
      return "map";
    case "Set":
    case "ReadonlySet":
      return "set";
    case "Blob":
    case "File":
      return "blob";
    case "Float64Array":
    case "Int8Array":
    case "Uint8ClampedArray":
    case "Int16Array":
    case "Uint16Array":
    case "Int32Array":
    case "Uint32Array":
    case "BigInt64Array":
    case "BigUint64Array":
    case "Float32Array":
    case "Uint8Array":
      return "typed_array";
    default:
      return "record";
  }
}

function bindings(file: Node) {
  const names: Identifier[] = [];
  function visit(node: Node) {
    if (isVariableDeclaration(node)) {
      if (isIdentifier(node.name) && node.parent.flags & NodeFlags.Let) names.push(node.name);
      if (isArrayBindingPattern(node.name)) {
        const first = node.name.elements[0];
        if (first && isBindingElement(first) && first.name && isIdentifier(first.name))
          names.push(first.name);
      }
    }
    node.forEachChild(visit);
  }
  visit(file);
  return names;
}

function hints(root: string) {
  const api = new API();
  try {
    const config = resolve(root, "tsconfig.json");
    const project = api.updateSnapshot({ openProjects: [config] }).getProject(config);
    if (!project) throw new Error("Could not load project");
    const modules = new Map<
      string,
      { sha256: string; bindings: Record<string, string | undefined> }
    >();
    for (const path of project.program.getSourceFileNames().toSorted()) {
      const key = relative(root, path);
      if (key.startsWith("..") || key.includes("node_modules/") || path.endsWith(".d.ts")) continue;
      const file = project.program.getSourceFile(path);
      if (!file || file.isDeclarationFile) continue;
      const ids = bindings(file);
      if (ids.length === 0) continue;
      const types = project.checker.getTypeAtLocation(ids);
      const proposals = new Map<string, string | undefined>();
      for (const [i, id] of ids.entries()) {
        const type = types[i];
        const kind = type && payload(project.checker, type);
        proposals.set(
          id.text,
          proposals.has(id.text) && proposals.get(id.text) !== kind ? undefined : kind,
        );
      }
      modules.set(key, {
        sha256: createHash("sha256").update(readFileSync(path)).digest("hex"),
        bindings: Object.fromEntries(proposals),
      });
    }
    return Object.fromEntries(modules);
  } finally {
    api.close();
  }
}

const root = process.argv[2];
if (root === undefined || root.length === 0) throw new Error("Expected project root");
process.stdout.write(JSON.stringify(hints(resolve(root))));
