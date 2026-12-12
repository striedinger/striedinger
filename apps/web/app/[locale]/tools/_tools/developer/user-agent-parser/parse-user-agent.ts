import { parse } from "bowser";

import { hasText } from "../../../../../../lib/values";

export interface UserAgentHints {
  readonly architecture?: string;
  readonly bitness?: string;
  readonly brands?: { readonly brand: string; readonly version: string }[];
  readonly fullVersionList?: { readonly brand: string; readonly version: string }[];
  readonly mobile?: boolean;
  readonly model?: string;
  readonly platform?: string;
  readonly platformVersion?: string;
}

export interface ParsedUserAgent {
  readonly bot: string | undefined;
  readonly browserName: string;
  readonly browserVersion: string;
  readonly engineName: string;
  readonly engineVersion: string;
  readonly osName: string;
  readonly osVersion: string;
  readonly osVersionName: string;
  readonly platformModel: string;
  readonly platformType: string;
  readonly platformVendor: string;
}

const botPatterns: readonly (readonly [RegExp, string])[] = [
  [/googlebot|google-inspectiontool|adsbot-google|mediapartners-google/iu, "Googlebot"],
  [/bingbot|bingpreview|msnbot/iu, "Bingbot"],
  [/duckduckbot/iu, "DuckDuckBot"],
  [/yandex(?:bot|images)/iu, "YandexBot"],
  [/baiduspider/iu, "Baiduspider"],
  [/applebot/iu, "Applebot"],
  [/facebookexternalhit|facebookcatalog|meta-externalagent/iu, "Facebook"],
  [/twitterbot/iu, "Twitterbot"],
  [/linkedinbot/iu, "LinkedInBot"],
  [/slackbot/iu, "Slackbot"],
  [/discordbot/iu, "Discordbot"],
  [/telegrambot/iu, "TelegramBot"],
  [/whatsapp/iu, "WhatsApp"],
  [/gptbot|chatgpt-user|oai-searchbot/iu, "OpenAI"],
  [/claudebot|claude-user|claude-searchbot|anthropic-ai/iu, "Anthropic"],
  [/perplexitybot/iu, "PerplexityBot"],
  [/ccbot/iu, "Common Crawl"],
  [/ahrefsbot/iu, "AhrefsBot"],
  [/semrushbot/iu, "SemrushBot"],
  [/petalbot/iu, "PetalBot"],
  [/headlesschrome/iu, "Headless Chrome"],
  [/phantomjs/iu, "PhantomJS"],
  [/^curl\//iu, "curl"],
  [/^wget\//iu, "Wget"],
  [/python-requests|python-urllib|aiohttp|httpx/iu, "Python"],
  [/^go-http-client/iu, "Go"],
  [/^axios\//iu, "Axios"],
  [/node-fetch|undici/iu, "Node.js"],
  [/postmanruntime/iu, "Postman"],
  [/\b(?:bot|crawler|spider|scraper|crawl|slurp|fetcher)\b/iu, ""],
];

export function detectBot(userAgent: string): string | undefined {
  for (const [pattern, name] of botPatterns) {
    if (pattern.test(userAgent)) return name;
  }
  return undefined;
}

export function parseUserAgent<HintsType extends UserAgentHints>(
  userAgent: string,
  hints?: Readonly<HintsType>,
): ParsedUserAgent {
  const clientHints = hints
    ? {
        ...(hints.brands ? { brands: hints.fullVersionList ?? hints.brands } : {}),
        ...(hints.mobile === undefined ? {} : { mobile: hints.mobile }),
        ...(hasText(hints.platform) ? { platform: hints.platform } : {}),
        ...(hasText(hints.platformVersion) ? { platformVersion: hints.platformVersion } : {}),
        ...(hasText(hints.architecture) ? { architecture: hints.architecture } : {}),
        ...(hasText(hints.model) ? { model: hints.model } : {}),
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
