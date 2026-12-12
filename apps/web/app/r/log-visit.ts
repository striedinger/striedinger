import "server-only";
import { getUpstashRestCredentials } from "../../lib/upstash-rest-credentials";

const visitsListKey = "card:visits";
const visitKeyPrefix = "card:visit:";
const maximumStoredVisits = 10_000;
const visitExpirySeconds = 2_592_000;
const crawlerPattern =
  /bot|crawler|spider|facebookexternalhit|slack|discord|whatsapp|telegram|linkedin|pinterest|embedly|cardyb|vkshare|tumblr|dataminr/iu;

export interface VisitServerData {
  readonly at: string;
  readonly city: string;
  readonly clientHints: {
    readonly brands: string;
    readonly mobile: string;
    readonly platform: string;
    readonly platformVersion: string;
  };
  readonly country: string;
  readonly doNotTrack: string;
  readonly fetchSite: string;
  readonly ip: string;
  readonly isCrawler: boolean;
  readonly language: string;
  readonly latitude: string;
  readonly longitude: string;
  readonly path: string;
  readonly postalCode: string;
  readonly purpose: string;
  readonly referrer: string;
  readonly region: string;
  readonly requestId: string;
  readonly targetUrl: string;
  readonly timezone: string;
  readonly userAgent: string;
}

export function isCrawler(userAgent: string): boolean {
  return crawlerPattern.test(userAgent);
}

export async function recordVisit(visitId: string, data: VisitServerData) {
  const credentials = getUpstashRestCredentials();

  if (!credentials) {
    process.stdout.write(`[card-visit] ${visitId} ${JSON.stringify(data)}\n`);
    return;
  }

  const visitKey = `${visitKeyPrefix}${visitId}`;

  try {
    const response = await fetch(`${credentials.url}/pipeline`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${credentials.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify([
        ["HSET", visitKey, "server", JSON.stringify(data)],
        ["EXPIRE", visitKey, visitExpirySeconds],
        ["LPUSH", visitsListKey, visitId],
        ["LTRIM", visitsListKey, 0, maximumStoredVisits - 1],
      ]),
    });

    if (!response.ok) {
      process.stderr.write(`[card-visit] KV write failed with status ${response.status}\n`);
    }
  } catch (error) {
    process.stderr.write(`[card-visit] KV write failed: ${String(error)}\n`);
  }
}
