import { parse } from "bowser";

export interface UserAgentHints {
  architecture?: string;
  bitness?: string;
  brands?: { brand: string; version: string }[];
  fullVersionList?: { brand: string; version: string }[];
  mobile?: boolean;
  model?: string;
  platform?: string;
  platformVersion?: string;
}

export interface ParsedUserAgent {
  bot: string | undefined;
  browserName: string;
  browserVersion: string;
  engineName: string;
  engineVersion: string;
  osName: string;
  osVersion: string;
  osVersionName: string;
  platformModel: string;
  platformType: string;
  platformVendor: string;
}

const botPatterns: readonly (readonly [RegExp, string])[] = [
  [/googlebot|google-inspectiontool|adsbot-google|mediapartners-google/i, "Googlebot"],
  [/bingbot|bingpreview|msnbot/i, "Bingbot"],
  [/duckduckbot/i, "DuckDuckBot"],
  [/yandex(?:bot|images)/i, "YandexBot"],
  [/baiduspider/i, "Baiduspider"],
  [/applebot/i, "Applebot"],
  [/facebookexternalhit|facebookcatalog|meta-externalagent/i, "Facebook"],
  [/twitterbot/i, "Twitterbot"],
  [/linkedinbot/i, "LinkedInBot"],
  [/slackbot/i, "Slackbot"],
  [/discordbot/i, "Discordbot"],
  [/telegrambot/i, "TelegramBot"],
  [/whatsapp/i, "WhatsApp"],
  [/gptbot|chatgpt-user|oai-searchbot/i, "OpenAI"],
  [/claudebot|claude-user|claude-searchbot|anthropic-ai/i, "Anthropic"],
  [/perplexitybot/i, "PerplexityBot"],
  [/ccbot/i, "Common Crawl"],
  [/ahrefsbot/i, "AhrefsBot"],
  [/semrushbot/i, "SemrushBot"],
  [/petalbot/i, "PetalBot"],
  [/headlesschrome/i, "Headless Chrome"],
  [/phantomjs/i, "PhantomJS"],
  [/^curl\//i, "curl"],
  [/^wget\//i, "Wget"],
  [/python-requests|python-urllib|aiohttp|httpx/i, "Python"],
  [/^go-http-client/i, "Go"],
  [/^axios\//i, "Axios"],
  [/node-fetch|undici/i, "Node.js"],
  [/postmanruntime/i, "Postman"],
  [/\b(?:bot|crawler|spider|scraper|crawl|slurp|fetcher)\b/i, ""],
];

/**
 * Guesses whether a user agent belongs to a crawler, preview fetcher, or script. Returns
 * its name, an empty string for an unnamed bot, or `undefined` for a person's browser.
 */
export function detectBot(userAgent: string) {
  for (const [pattern, name] of botPatterns) {
    if (pattern.test(userAgent)) return name;
  }
  return undefined;
}

/** Reads a user agent, refined by User-Agent Client Hints when the browser provides them. */
export function parseUserAgent(userAgent: string, hints?: UserAgentHints): ParsedUserAgent {
  const clientHints = hints
    ? {
        ...(hints.brands ? { brands: hints.fullVersionList ?? hints.brands } : {}),
        ...(hints.mobile === undefined ? {} : { mobile: hints.mobile }),
        ...(hints.platform ? { platform: hints.platform } : {}),
        ...(hints.platformVersion ? { platformVersion: hints.platformVersion } : {}),
        ...(hints.architecture ? { architecture: hints.architecture } : {}),
        ...(hints.model ? { model: hints.model } : {}),
      }
    : undefined;
  const result = parse(userAgent, clientHints);
  return {
    bot: detectBot(userAgent),
    browserName: result.browser.name ?? "",
    browserVersion: result.browser.version ?? "",
    engineName: result.engine.name ?? "",
    engineVersion: result.engine.version ?? "",
    osName: result.os.name ?? "",
    osVersion: result.os.version ?? "",
    osVersionName: result.os.versionName ?? "",
    platformModel: result.platform.model ?? "",
    platformType: result.platform.type ?? "",
    platformVendor: result.platform.vendor ?? "",
  };
}
