import { describe, expect, it } from "vitest";

import type { JsonValue } from "../../../../json/types";
import type { JsonDiffOptions, JsonPatchOperation } from "./diff-json";

import { diffJson, toPointer } from "./diff-json";

const strict: JsonDiffOptions = { ignoreArrayOrder: false, numericTolerance: 0 };

function applyPatch(document: JsonValue, operations: readonly JsonPatchOperation[]) {
  let result = structuredClone(document);
  for (const operation of operations) {
    const segments = operation.path
      .split("/")
      .slice(1)
      .map(function unescapeSegment(segment) {
        return segment.replaceAll("~1", "/").replaceAll("~0", "~");
      });
    const key = segments.pop();
    if (key === undefined) {
      if (operation.op !== "remove") result = structuredClone(operation.value);
      continue;
    }
    let parent = result as Record<string, JsonValue> | JsonValue[];
    for (const segment of segments) {
      parent = (parent as Record<string, JsonValue>)[segment] as Record<string, JsonValue>;
    }
    if (Array.isArray(parent)) {
      const index = key === "-" ? parent.length : Number(key);
      if (operation.op === "add") parent.splice(index, 0, operation.value);
      else if (operation.op === "remove") parent.splice(index, 1);
      else parent[index] = operation.value;
    } else if (operation.op === "remove") {
      Reflect.deleteProperty(parent, key);
    } else {
      parent[key] = operation.value;
    }
  }
  return result;
}

describe("diffJson", function () {
  it("ignores key order and reports added, removed, and changed paths", function () {
    const before = { a: 1, b: { c: true, d: "x" }, e: [1] };
    const after = { b: { d: "y", c: true }, a: 1, f: null, e: [1] };
    expect(diffJson(before, after, strict).differences).toEqual([
      { kind: "changed", path: ["b", "d"], beforePath: ["b", "d"], before: "x", after: "y" },
      { kind: "added", path: ["f"], after: null },
    ]);
    expect(diffJson({ a: 1 }, { a: 1 }, strict).differences).toEqual([]);
    expect(diffJson({ a: 1, gone: 2 }, { a: 1 }, strict).differences).toEqual([
      { kind: "removed", path: ["gone"], before: 2 },
    ]);
  });

  it("aligns arrays so an insertion is not reported as many changes", function () {
    const { differences } = diffJson([1, 2, 3], [0, 1, 2, 3], strict);
    expect(differences).toEqual([{ kind: "added", path: [0], after: 0 }]);
  });

  it("can ignore array order and tolerate small numeric differences", function () {
    expect(
      diffJson([1, 2, 3], [3, 1, 2], { ...strict, ignoreArrayOrder: true }).differences,
    ).toEqual([]);
    expect(
      diffJson({ x: 1.0001 }, { x: 1 }, { ...strict, numericTolerance: 0.001 }).differences,
    ).toEqual([]);
    expect(
      diffJson({ x: 1.1 }, { x: 1 }, { ...strict, numericTolerance: 0.001 }).differences,
    ).toHaveLength(1);
  });

  it("produces a JSON Patch that turns the first document into the second", function () {
    const cases: Array<[JsonValue, JsonValue]> = [
      [
        { a: [1, 2, 3, 4], b: "x" },
        { a: [0, 2, 5, 4, 6], c: { "d/e": 1 } },
      ],
      [
        [{ id: 1, v: 1 }, { id: 2 }],
        [{ id: 2 }, { id: 1, v: 2 }, { id: 3 }],
      ],
      [1, "one"],
    ];
    for (const [before, after] of cases) {
      expect(applyPatch(before, diffJson(before, after, strict).patch)).toEqual(after);
    }
  });

  it("produces a JSON Patch with the same items when array order is ignored", function () {
    const options = { ...strict, ignoreArrayOrder: true };
    const before = { list: [1, 2, 3] };
    const after = { list: [3, 4, 1] };
    const patched = applyPatch(before, diffJson(before, after, options).patch);
    expect(diffJson(patched, after, options).differences).toEqual([]);
  });

  it("escapes JSON Pointer segments", function () {
    expect(toPointer(["a/b", "c~d", 0])).toBe("/a~1b/c~0d/0");
  });
});
