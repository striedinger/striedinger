import type { CountingMethod } from "../shared/text-length";

type LimitFieldKey =
  | "Post"
  | "Caption"
  | "Bio"
  | "Headline"
  | "Title"
  | "Description"
  | "Title tag"
  | "Meta description";

export interface PlatformLimit {
  field: LimitFieldKey;
  hashtagLimit?: number;
  id: string;
  limit: number;
  method: CountingMethod;
  /** A brand name, shown as is in every language. */
  platform: string;
  /** Estimated rendered width a search result fits before it is cut off. */
  pixelLimit?: number;
}

/** Character limits as each platform enforces or recommends them. */
export const platformLimits: readonly PlatformLimit[] = [
  { id: "x", platform: "X", field: "Post", limit: 280, method: "twitter" },
  { id: "threads", platform: "Threads", field: "Post", limit: 500, method: "code-points" },
  { id: "bluesky", platform: "Bluesky", field: "Post", limit: 300, method: "graphemes" },
  { id: "mastodon", platform: "Mastodon", field: "Post", limit: 500, method: "mastodon" },
  {
    id: "instagram",
    platform: "Instagram",
    field: "Caption",
    limit: 2200,
    method: "code-points",
    hashtagLimit: 30,
  },
  { id: "instagram-bio", platform: "Instagram", field: "Bio", limit: 150, method: "code-points" },
  { id: "linkedin", platform: "LinkedIn", field: "Post", limit: 3000, method: "code-points" },
  {
    id: "linkedin-headline",
    platform: "LinkedIn",
    field: "Headline",
    limit: 220,
    method: "code-points",
  },
  { id: "facebook", platform: "Facebook", field: "Post", limit: 63_206, method: "code-points" },
  { id: "tiktok", platform: "TikTok", field: "Caption", limit: 4000, method: "code-points" },
  { id: "youtube-title", platform: "YouTube", field: "Title", limit: 100, method: "code-points" },
  {
    id: "youtube-description",
    platform: "YouTube",
    field: "Description",
    limit: 5000,
    method: "code-points",
  },
  {
    id: "pinterest-title",
    platform: "Pinterest",
    field: "Title",
    limit: 100,
    method: "code-points",
  },
  {
    id: "pinterest-description",
    platform: "Pinterest",
    field: "Description",
    limit: 500,
    method: "code-points",
  },
  {
    id: "seo-title",
    platform: "Google",
    field: "Title tag",
    limit: 60,
    method: "code-points",
    pixelLimit: 580,
  },
  {
    id: "seo-description",
    platform: "Google",
    field: "Meta description",
    limit: 160,
    method: "code-points",
    pixelLimit: 920,
  },
];

const arialWidths =
  "278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584"
    .split(",")
    .map(Number);

/**
 * Estimates how wide text renders in a search result, using Arial's advance widths: 20px for
 * titles and 14px for descriptions, as Google shows them on desktop.
 */
export function estimatePixelWidth(text: string, fontSize: number) {
  let units = 0;
  for (const character of text) {
    const codePoint = character.codePointAt(0) ?? 0;
    if (codePoint >= 0x20 && codePoint <= 0x7e) units += arialWidths[codePoint - 0x20] ?? 556;
    else if (codePoint >= 0x2e_80) units += 1000;
    else if (codePoint >= 0x03_00 && codePoint <= 0x03_6f) units += 0;
    else units += 556;
  }
  return Math.round((units * fontSize) / 1000);
}

/** Hashtags in text, such as `#launch`, counted the way Instagram limits them. */
export function findHashtags(text: string) {
  return Array.from(
    text.matchAll(/(?:^|[^\p{L}\p{N}_&/])#([\p{L}\p{N}_]*\p{L}[\p{L}\p{N}_]*)/gu),
    function selectTag(match) {
      return match[1] ?? "";
    },
  );
}

/** Mentions in text, such as `@name`. */
export function findMentions(text: string) {
  return Array.from(
    text.matchAll(/(?:^|[^\p{L}\p{N}_.])@([\p{L}\p{N}_.]{1,30})/gu),
    function selectMention(match) {
      return match[1] ?? "";
    },
  );
}
