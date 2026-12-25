import type { CanvasOperation } from "./shared-stroke";

const maximumKeepaliveLength = 60_000;
const requestTimeoutMilliseconds = 15_000;

export async function saveCanvasOperations<OperationsType extends CanvasOperation[]>(
  operations: Readonly<OperationsType>,
): Promise<boolean> {
  const body = JSON.stringify(operations);
  const response = await fetch("/canvas-strokes.json", {
    body,
    headers: { "Content-Type": "application/json" },
    keepalive: body.length <= maximumKeepaliveLength,
    method: "POST",
    signal: AbortSignal.timeout(requestTimeoutMilliseconds),
  });
  return response.ok;
}
