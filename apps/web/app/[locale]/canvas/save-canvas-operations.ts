"use server";

import { getClientIdentifier } from "../../../lib/client-identifier";
import { isRateLimited } from "../../../lib/rate-limit";
import { appendCanvasOperations } from "./canvas-storage";
import { maximumOperationsPerBatch, parseOperations } from "./shared-stroke";

const maximumClockLead = 60_000;

export async function saveCanvasOperations(input: unknown): Promise<boolean> {
  if (!Array.isArray(input) || input.length > maximumOperationsPerBatch) return false;
  const latestOrder = Date.now() + maximumClockLead;
  const operations = parseOperations(input).filter(function hasPlausibleOrder(operation) {
    return operation.type === "remove" || operation.stroke.order <= latestOrder;
  });
  if (operations.length === 0) return true;
  const isLimited = await isRateLimited({
    identifier: await getClientIdentifier(),
    maximumRequests: 120,
    scope: "canvas",
    windowMilliseconds: 60_000,
  });
  if (isLimited) return false;
  try {
    await appendCanvasOperations(operations);
    return true;
  } catch (error) {
    process.stderr.write(`[canvas] Saving failed: ${String(error)}\n`);
    return false;
  }
}
