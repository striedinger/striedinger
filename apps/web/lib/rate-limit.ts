import { createHash } from "node:crypto";

import type { UpstashRestCredentials } from "./upstash-rest-credentials";
import "server-only";

import { getUpstashRestCredentials } from "./upstash-rest-credentials";
import { hasText, isRecord } from "./values";

interface RateLimitOptions {
  readonly failClosed?: boolean;
  readonly identifier: string;
  readonly maximumRequests: number;
  readonly scope: string;
  readonly windowMilliseconds: number;
}

const maximumTrackedBuckets = 2_000;
const requestHistory = new Map<string, number[]>();

export async function isRateLimited(options: RateLimitOptions): Promise<boolean> {
  const credentials = getUpstashRestCredentials();
  if (!credentials) return checkLocalRateLimit(options);

  const durableResult = await checkDurableRateLimit(credentials, options);
  if (durableResult !== undefined) return durableResult;

  return options.failClosed === true || checkLocalRateLimit(options);
}

function checkLocalRateLimit({
  identifier,
  maximumRequests,
  scope,
  windowMilliseconds,
}: RateLimitOptions): boolean {
  const now = Date.now();
  const bucketKey = `${scope}:${identifier}`;
  const windowStart = now - windowMilliseconds;
  const recentRequests = (requestHistory.get(bucketKey) ?? []).filter(function isRecent(timestamp) {
    return timestamp > windowStart;
  });

  if (recentRequests.length >= maximumRequests) return true;

  recentRequests.push(now);
  requestHistory.delete(bucketKey);
  requestHistory.set(bucketKey, recentRequests);

  if (requestHistory.size > maximumTrackedBuckets) {
    const oldestBucket = requestHistory.keys().next().value;
    if (hasText(oldestBucket)) requestHistory.delete(oldestBucket);
  }

  return false;
}

async function checkDurableRateLimit(
  credentials: UpstashRestCredentials,
  { identifier, maximumRequests, scope, windowMilliseconds }: RateLimitOptions,
): Promise<boolean | undefined> {
  const identifierHash = createHash("sha256").update(identifier).digest("hex").slice(0, 24);
  const windowNumber = Math.floor(Date.now() / windowMilliseconds);
  const bucketKey = `rate-limit:${scope}:${identifierHash}:${windowNumber}`;

  try {
    const response = await fetch(`${credentials.url}/pipeline`, {
      method: "POST",
      headers: { Authorization: `Bearer ${credentials.token}`, "Content-Type": "application/json" },
      body: JSON.stringify([
        ["INCR", bucketKey],
        ["PEXPIRE", bucketKey, windowMilliseconds * 2, "NX"],
      ]),
      cache: "no-store",
      signal: AbortSignal.timeout(1_500),
    });
    if (!response.ok) return undefined;

    const results: unknown = await response.json();
    if (!Array.isArray(results)) return undefined;
    const first: unknown = results[0];
    if (!isRecord(first)) return undefined;
    const requestCount = Number(first["result"]);
    return Number.isFinite(requestCount) ? requestCount > maximumRequests : undefined;
  } catch {
    return undefined;
  }
}
