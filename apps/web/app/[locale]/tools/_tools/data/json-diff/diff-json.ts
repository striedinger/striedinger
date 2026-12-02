import type { JsonValue } from "../../../../json/types";

export type JsonPathSegment = number | string;

/** One difference between two documents, located by its path in the document it belongs to. */
export type JsonDifference =
  | { kind: "added"; path: JsonPathSegment[]; after: JsonValue }
  | {
      kind: "changed";
      path: JsonPathSegment[];
      beforePath: JsonPathSegment[];
      before: JsonValue;
      after: JsonValue;
    }
  | { kind: "removed"; path: JsonPathSegment[]; before: JsonValue };

/** An RFC 6902 JSON Patch operation. */
export type JsonPatchOperation =
  | { op: "add"; path: string; value: JsonValue }
  | { op: "remove"; path: string }
  | { op: "replace"; path: string; value: JsonValue };

export interface JsonDiffOptions {
  ignoreArrayOrder: boolean;
  /** Numbers whose difference is at most this are equal. */
  numericTolerance: number;
}

export interface JsonDiffResult {
  differences: JsonDifference[];
  /** Turns the first document into the second when applied in order. */
  patch: JsonPatchOperation[];
}

const maximumLcsCells = 4_000_000;

/** Compares two JSON values structurally: object key order never counts as a change. */
export function diffJson(
  before: JsonValue,
  after: JsonValue,
  options: JsonDiffOptions,
): JsonDiffResult {
  const differences: JsonDifference[] = [];
  const patch: JsonPatchOperation[] = [];

  function isEqual(left: JsonValue, right: JsonValue): boolean {
    if (typeof left === "number" && typeof right === "number") {
      return Math.abs(left - right) <= options.numericTolerance;
    }
    if (left === null || right === null || typeof left !== "object" || typeof right !== "object") {
      return left === right;
    }
    if (Array.isArray(left) || Array.isArray(right)) {
      if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length)
        return false;
      if (options.ignoreArrayOrder) return matchUnordered(left, right).unmatchedLeft.length === 0;
      return left.every(function matchesItem(item, index) {
        const other = right[index];
        return other !== undefined && isEqual(item, other);
      });
    }
    const leftKeys = Object.keys(left);
    if (leftKeys.length !== Object.keys(right).length) return false;
    return leftKeys.every(function matchesKey(key) {
      const leftValue = left[key];
      const rightValue = right[key];
      return leftValue !== undefined && rightValue !== undefined && isEqual(leftValue, rightValue);
    });
  }

  function matchUnordered(left: readonly JsonValue[], right: readonly JsonValue[]) {
    const usedRight = new Set<number>();
    const unmatchedLeft: number[] = [];
    for (const [leftIndex, leftItem] of left.entries()) {
      const match = right.findIndex(function isUnusedEqual(rightItem, rightIndex) {
        return !usedRight.has(rightIndex) && isEqual(leftItem, rightItem);
      });
      if (match === -1) unmatchedLeft.push(leftIndex);
      else usedRight.add(match);
    }
    const unmatchedRight = right
      .map(function toIndex(_, index) {
        return index;
      })
      .filter(function isUnused(index) {
        return !usedRight.has(index);
      });
    return { unmatchedLeft, unmatchedRight };
  }

  function compare(
    left: JsonValue,
    right: JsonValue,
    beforePath: JsonPathSegment[],
    afterPath: JsonPathSegment[],
  ) {
    if (isPlainObject(left) && isPlainObject(right)) {
      compareObjects(left, right, beforePath, afterPath);
      return;
    }
    if (Array.isArray(left) && Array.isArray(right)) {
      compareArrays(left, right, beforePath, afterPath);
      return;
    }
    if (!isEqual(left, right)) {
      differences.push({
        kind: "changed",
        path: afterPath,
        beforePath,
        before: left,
        after: right,
      });
      patch.push({ op: "replace", path: toPointer(beforePath), value: right });
    }
  }

  function compareObjects(
    left: Readonly<Record<string, JsonValue>>,
    right: Readonly<Record<string, JsonValue>>,
    beforePath: JsonPathSegment[],
    afterPath: JsonPathSegment[],
  ) {
    for (const [key, leftValue] of Object.entries(left)) {
      if (!Object.hasOwn(right, key)) {
        differences.push({ kind: "removed", path: [...beforePath, key], before: leftValue });
        patch.push({ op: "remove", path: toPointer([...beforePath, key]) });
        continue;
      }
      const rightValue = right[key];
      if (rightValue !== undefined) {
        compare(leftValue, rightValue, [...beforePath, key], [...afterPath, key]);
      }
    }
    for (const [key, rightValue] of Object.entries(right)) {
      if (Object.hasOwn(left, key)) continue;
      differences.push({ kind: "added", path: [...afterPath, key], after: rightValue });
      patch.push({ op: "add", path: toPointer([...beforePath, key]), value: rightValue });
    }
  }

  function compareArrays(
    left: readonly JsonValue[],
    right: readonly JsonValue[],
    beforePath: JsonPathSegment[],
    afterPath: JsonPathSegment[],
  ) {
    if (options.ignoreArrayOrder) {
      const { unmatchedLeft, unmatchedRight } = matchUnordered(left, right);
      for (const index of unmatchedLeft) {
        differences.push({
          kind: "removed",
          path: [...beforePath, index],
          before: left[index] ?? null,
        });
      }
      for (const index of unmatchedRight) {
        differences.push({
          kind: "added",
          path: [...afterPath, index],
          after: right[index] ?? null,
        });
      }
      for (const index of unmatchedLeft.toReversed()) {
        patch.push({ op: "remove", path: toPointer([...beforePath, index]) });
      }
      for (const index of unmatchedRight) {
        patch.push({
          op: "add",
          path: toPointer([...beforePath, "-"]),
          value: right[index] ?? null,
        });
      }
      return;
    }

    const steps = alignArrays(left, right, isEqual);
    const patchStart = patch.length;
    const arrayPatch: JsonPatchOperation[][] = [];
    let leftPosition = 0;
    for (const step of steps) {
      if (step.kind === "same") {
        leftPosition = step.leftIndex + 1;
        continue;
      }
      if (step.kind === "removed") {
        differences.push({
          kind: "removed",
          path: [...beforePath, step.leftIndex],
          before: left[step.leftIndex] ?? null,
        });
        arrayPatch.push([{ op: "remove", path: toPointer([...beforePath, step.leftIndex]) }]);
        leftPosition = step.leftIndex + 1;
        continue;
      }
      if (step.kind === "added") {
        differences.push({
          kind: "added",
          path: [...afterPath, step.rightIndex],
          after: right[step.rightIndex] ?? null,
        });
        arrayPatch.push([
          {
            op: "add",
            path: toPointer([...beforePath, leftPosition]),
            value: right[step.rightIndex] ?? null,
          },
        ]);
        continue;
      }
      const nestedStart = patch.length;
      compare(
        left[step.leftIndex] ?? null,
        right[step.rightIndex] ?? null,
        [...beforePath, step.leftIndex],
        [...afterPath, step.rightIndex],
      );
      arrayPatch.push(patch.splice(nestedStart));
      leftPosition = step.leftIndex + 1;
    }
    patch.splice(patchStart);
    for (const operations of arrayPatch.toReversed()) patch.push(...operations);
  }

  compare(before, after, [], []);
  return { differences, patch };
}

type AlignmentStep =
  | { kind: "added"; rightIndex: number }
  | { kind: "paired"; leftIndex: number; rightIndex: number }
  | { kind: "removed"; leftIndex: number }
  | { kind: "same"; leftIndex: number; rightIndex: number };

/**
 * Lines up two arrays by their longest common subsequence, pairing the leftovers between
 * matches so a changed item reads as a change rather than a removal and an addition.
 */
function alignArrays(
  left: readonly JsonValue[],
  right: readonly JsonValue[],
  isEqual: (leftItem: JsonValue, rightItem: JsonValue) => boolean,
): AlignmentStep[] {
  const anchors: Array<[number, number]> = [];
  if (left.length * right.length <= maximumLcsCells) {
    const columns = right.length + 1;
    const lengths = new Uint32Array((left.length + 1) * columns);
    for (let leftIndex = left.length - 1; leftIndex >= 0; leftIndex -= 1) {
      for (let rightIndex = right.length - 1; rightIndex >= 0; rightIndex -= 1) {
        const cell = leftIndex * columns + rightIndex;
        lengths[cell] = isEqual(left[leftIndex] ?? null, right[rightIndex] ?? null)
          ? (lengths[cell + columns + 1] ?? 0) + 1
          : Math.max(lengths[cell + columns] ?? 0, lengths[cell + 1] ?? 0);
      }
    }
    let leftIndex = 0;
    let rightIndex = 0;
    while (leftIndex < left.length && rightIndex < right.length) {
      const cell = leftIndex * columns + rightIndex;
      if (isEqual(left[leftIndex] ?? null, right[rightIndex] ?? null)) {
        anchors.push([leftIndex, rightIndex]);
        leftIndex += 1;
        rightIndex += 1;
      } else if ((lengths[cell + columns] ?? 0) >= (lengths[cell + 1] ?? 0)) {
        leftIndex += 1;
      } else {
        rightIndex += 1;
      }
    }
  } else {
    const shared = Math.min(left.length, right.length);
    for (let index = 0; index < shared; index += 1) {
      if (isEqual(left[index] ?? null, right[index] ?? null)) anchors.push([index, index]);
    }
  }

  const steps: AlignmentStep[] = [];
  let leftStart = 0;
  let rightStart = 0;
  for (const [leftAnchor, rightAnchor] of [...anchors, [left.length, right.length] as const]) {
    const removedCount = leftAnchor - leftStart;
    const addedCount = rightAnchor - rightStart;
    const pairedCount = Math.min(removedCount, addedCount);
    for (let offset = 0; offset < pairedCount; offset += 1) {
      steps.push({
        kind: "paired",
        leftIndex: leftStart + offset,
        rightIndex: rightStart + offset,
      });
    }
    for (let offset = pairedCount; offset < removedCount; offset += 1) {
      steps.push({ kind: "removed", leftIndex: leftStart + offset });
    }
    for (let offset = pairedCount; offset < addedCount; offset += 1) {
      steps.push({ kind: "added", rightIndex: rightStart + offset });
    }
    if (leftAnchor < left.length) {
      steps.push({ kind: "same", leftIndex: leftAnchor, rightIndex: rightAnchor });
    }
    leftStart = leftAnchor + 1;
    rightStart = rightAnchor + 1;
  }
  return steps;
}

function isPlainObject(value: JsonValue): value is Record<string, JsonValue> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/** Writes a path as an RFC 6901 JSON Pointer. */
export function toPointer(path: readonly JsonPathSegment[]) {
  return path
    .map(function escapeSegment(segment) {
      return `/${String(segment).replaceAll("~", "~0").replaceAll("/", "~1")}`;
    })
    .join("");
}
