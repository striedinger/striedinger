import type { NextRequest } from "next/server";

import { getClientIdentifierFromHeaders } from "../../lib/client-identifier";
import { isRateLimited } from "../../lib/rate-limit";
import { readBodyWithinLimit } from "../../lib/read-body-within-limit";
import { readCspViolations } from "./read-csp-violations";

const maximumBodyBytes = 64 * 1024;
const maximumRememberedViolations = 500;
const loggedViolationKeys = new Set<string>();

export async function POST<RequestType extends NextRequest>(request: Readonly<RequestType>) {
  const contentType = request.headers.get("content-type") ?? "";
  const text = await readBodyWithinLimit(request, maximumBodyBytes);
  if (text === undefined) return new Response(null, { status: 413 });

  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return new Response(null, { status: 400 });
  }

  const limited = await isRateLimited({
    identifier: getClientIdentifierFromHeaders(request.headers),
    maximumRequests: 30,
    scope: "csp-report",
    windowMilliseconds: 60_000,
  });
  if (limited) return new Response(null, { status: 204 });

  for (const violation of readCspViolations(contentType, body)) {
    const key = `${violation.directive} ${violation.blocked} ${violation.document}`;
    if (loggedViolationKeys.has(key)) continue;
    if (loggedViolationKeys.size >= maximumRememberedViolations) loggedViolationKeys.clear();
    loggedViolationKeys.add(key);

    process.stderr.write(`${JSON.stringify({ event: "csp-violation", ...violation })}\n`);
  }

  return new Response(null, { status: 204 });
}
