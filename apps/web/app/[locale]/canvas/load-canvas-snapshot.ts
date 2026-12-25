import { connection } from "next/server";
import "server-only";

import type { CanvasSnapshot } from "./shared-stroke";

import { readCanvasOperations } from "./canvas-storage";
import { compactOperations } from "./compact-operations";

export async function loadCanvasSnapshot(): Promise<CanvasSnapshot | null> {
  await connection();
  try {
    const operations = await readCanvasOperations();
    return { now: Date.now(), operations: compactOperations(operations) };
  } catch (error) {
    process.stderr.write(`[canvas] Loading failed: ${String(error)}\n`);
    return null;
  }
}
