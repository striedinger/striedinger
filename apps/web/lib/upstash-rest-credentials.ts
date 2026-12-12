import { hasText } from "./values";
import "server-only";

export interface UpstashRestCredentials {
  readonly token: string;
  readonly url: string;
}

export function getUpstashRestCredentials(): UpstashRestCredentials | undefined {
  const url = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN;

  return hasText(url) && hasText(token) ? { token, url } : undefined;
}
