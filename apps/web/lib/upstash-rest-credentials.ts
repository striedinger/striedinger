import { hasText } from "./values";
import "server-only";

export interface UpstashRestCredentials {
  readonly token: string;
  readonly url: string;
}

export function getUpstashRestCredentials(): UpstashRestCredentials | undefined {
  const {
    KV_REST_API_TOKEN,
    KV_REST_API_URL,
    UPSTASH_KV_REST_API_TOKEN,
    UPSTASH_KV_REST_API_URL,
    UPSTASH_REDIS_REST_TOKEN,
    UPSTASH_REDIS_REST_URL,
  } = process.env;

  return (
    createCredentials(UPSTASH_KV_REST_API_URL, UPSTASH_KV_REST_API_TOKEN) ??
    createCredentials(KV_REST_API_URL, KV_REST_API_TOKEN) ??
    createCredentials(UPSTASH_REDIS_REST_URL, UPSTASH_REDIS_REST_TOKEN)
  );
}

function createCredentials(
  url: string | undefined,
  token: string | undefined,
): UpstashRestCredentials | undefined {
  return hasText(url) && hasText(token) ? { token, url } : undefined;
}
