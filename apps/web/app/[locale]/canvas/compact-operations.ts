import type { CanvasOperation } from "./shared-stroke";

export function compactOperations(operations: readonly CanvasOperation[]): CanvasOperation[] {
  const removedIds = new Set(
    operations.flatMap(function readRemovedId(operation) {
      return operation.type === "remove" ? [operation.id] : [];
    }),
  );
  return operations.filter(function isStillNeeded(operation) {
    return operation.type === "remove" || !removedIds.has(operation.stroke.id);
  });
}
