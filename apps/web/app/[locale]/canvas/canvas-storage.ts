import "server-only";
import { getUpstashRestCredentials } from "../../../lib/upstash-rest-credentials";
import { isRecord } from "../../../lib/values";
import { type CanvasOperation, parseOperations } from "./shared-stroke";

const streamKey = `canvas:v1:${process.env["VERCEL_ENV"] ?? "development"}:operations`;
const operationField = "operation";
const maximumStoredOperations = 2_000;
const operationsPerPage = 250;
const maximumPages = 12;
const requestTimeoutMilliseconds = 5_000;

declare global {
  var localCanvasOperations: CanvasOperation[] | undefined;
}

async function runCommands(
  commands: ReadonlyArray<ReadonlyArray<string | number>>,
): Promise<unknown[]> {
  const credentials = getUpstashRestCredentials();
  if (!credentials) throw new Error("Canvas storage is not configured");
  const response = await fetch(`${credentials.url}/pipeline`, {
    body: JSON.stringify(commands),
    cache: "no-store",
    headers: { Authorization: `Bearer ${credentials.token}`, "Content-Type": "application/json" },
    method: "POST",
    signal: AbortSignal.timeout(requestTimeoutMilliseconds),
  });
  if (!response.ok) throw new Error(`Canvas storage failed with status ${response.status}`);
  const results: unknown = await response.json();
  if (!Array.isArray(results))
    throw new TypeError("Canvas storage returned an unexpected response");
  return results.map(function readResult(entry: unknown) {
    if (!isRecord(entry) || entry["error"] !== undefined) {
      throw new Error("Canvas storage rejected a command");
    }
    return entry["result"];
  });
}

export async function appendCanvasOperations(operations: readonly CanvasOperation[]) {
  if (!getUpstashRestCredentials()) {
    globalThis.localCanvasOperations = [...readLocalOperations(), ...operations].slice(
      -maximumStoredOperations,
    );
    return;
  }
  await runCommands(
    operations.map(function createAppendCommand(operation) {
      return [
        "XADD",
        streamKey,
        "MAXLEN",
        "~",
        maximumStoredOperations,
        "*",
        operationField,
        JSON.stringify(operation),
      ];
    }),
  );
}

function parseStreamEntry(entry: unknown): { id: string; operations: CanvasOperation[] } {
  if (!Array.isArray(entry)) throw new TypeError("Canvas storage returned an unexpected entry");
  const id: unknown = entry[0];
  const fields: unknown = entry[1];
  if (typeof id !== "string" || !Array.isArray(fields)) {
    throw new TypeError("Canvas storage returned an unexpected entry");
  }
  const serialized: unknown = fields[1];
  const operation: unknown = typeof serialized === "string" ? JSON.parse(serialized) : undefined;
  return { id, operations: parseOperations([operation]) };
}

async function readPages(start: string, remainingPages: number): Promise<CanvasOperation[]> {
  const [result] = await runCommands([
    ["XRANGE", streamKey, start, "+", "COUNT", operationsPerPage],
  ]);
  if (!Array.isArray(result)) throw new TypeError("Canvas storage returned an unexpected range");
  const entries = result.map(function readEntry(entry: unknown) {
    return parseStreamEntry(entry);
  });
  const operations = entries.flatMap(function readOperations(entry: {
    readonly operations: readonly CanvasOperation[];
  }) {
    return entry.operations;
  });
  const lastEntry = entries.at(-1);
  if (!lastEntry || entries.length < operationsPerPage || remainingPages <= 1) return operations;
  return [...operations, ...(await readPages(`(${lastEntry.id}`, remainingPages - 1))];
}

export function readCanvasOperations(): Promise<CanvasOperation[]> {
  return getUpstashRestCredentials()
    ? readPages("-", maximumPages)
    : Promise.resolve(readLocalOperations());
}

function readLocalOperations(): CanvasOperation[] {
  return globalThis.localCanvasOperations ?? [];
}
