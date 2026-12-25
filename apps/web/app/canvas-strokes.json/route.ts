import { getClientIdentifierFromHeaders } from "../../lib/client-identifier";
import { isRateLimited } from "../../lib/rate-limit";
import { readBodyWithinLimit } from "../../lib/read-body-within-limit";
import { appendCanvasOperations } from "../[locale]/canvas/canvas-storage";
import {
  type CanvasOperation,
  maximumOperationsPerBatch,
  parseOperations,
} from "../[locale]/canvas/shared-stroke";

const maximumBodyBytes = 1024 * 1024;
const maximumClockLead = 60_000;

export async function POST<RequestType extends Request>(request: Readonly<RequestType>) {
  if (!isSameOrigin(request.headers)) return createEmptyResponse(403);
  const text = await readBodyWithinLimit(request, maximumBodyBytes);
  if (text === undefined) return createEmptyResponse(413);

  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return createEmptyResponse(400);
  }
  if (!Array.isArray(body) || body.length > maximumOperationsPerBatch) {
    return createEmptyResponse(400);
  }

  const now = Date.now();
  const operations = parseOperations(body).map(function limitOrder(operation): CanvasOperation {
    if (operation.type === "remove" || operation.stroke.order <= now + maximumClockLead) {
      return operation;
    }
    return { stroke: { ...operation.stroke, order: now }, type: "add" };
  });
  if (operations.length === 0) return createEmptyResponse(204);

  const isLimited = await isRateLimited({
    identifier: getClientIdentifierFromHeaders(request.headers),
    maximumRequests: 120,
    scope: "canvas",
    windowMilliseconds: 60_000,
  });
  if (isLimited) return createEmptyResponse(429);

  try {
    await appendCanvasOperations(operations);
    return createEmptyResponse(204);
  } catch (error) {
    process.stderr.write(`[canvas] Saving failed: ${String(error)}\n`);
    return createEmptyResponse(503);
  }
}

function isSameOrigin(headers: Headers): boolean {
  const origin = headers.get("origin");
  const host = headers.get("host");
  if (origin === null || host === null) return false;
  return URL.parse(origin)?.host === host;
}

function createEmptyResponse(status: number) {
  return new Response(null, { status, headers: { "Cache-Control": "no-store" } });
}
