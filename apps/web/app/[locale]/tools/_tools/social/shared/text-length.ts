/** How a platform counts text toward its limit. */
export type CountingMethod = "twitter" | "graphemes" | "code-points" | "mastodon";

/** A counted piece of text: one character, emoji, or link, with the span it covers. */
interface WeightedUnit {
  end: number;
  start: number;
  weight: number;
}

export interface TextMeasure {
  length: number;
  /** The index in the measured text where the limit is first exceeded, or `null`. */
  overflowIndex: number | null;
}

const twitterLinkLength = 23;
const twitterSingleWeightRanges: readonly (readonly [number, number])[] = [
  [0x00_00, 0x10_ff],
  [0x20_00, 0x20_0d],
  [0x20_10, 0x20_1f],
  [0x20_32, 0x20_37],
];

const topLevelDomains =
  "com|org|net|edu|gov|io|co|dev|app|me|ly|gg|ai|xyz|info|tv|fm|so|to|sh|uk|de|fr|es|it|nl|eu|jp|cn|br|ca|au|in|ru|ch|se|no|pl|mx|ar|us|link|blog|news|social|page|site|shop|store";
const urlPattern = new RegExp(
  String.raw`(?:https?:\/\/[^\s<>"]+|(?<![@\w.\-/])(?:[a-z\d](?:[a-z\d-]*[a-z\d])?\.)+(?:${topLevelDomains})\b(?:[/?#][^\s<>"]*)?)`,
  "giu",
);
const trailingPunctuation = /[.,!?;:)\]}'"…]+$/u;
const emojiPattern = /\p{Extended_Pictographic}|\p{Regional_Indicator}|⃣/u;

/** The links in text, as platforms detect them, without trailing punctuation. */
export function findLinks(text: string): { end: number; start: number; url: string }[] {
  return Array.from(text.matchAll(urlPattern), function trimLink(match) {
    const url = match[0].replace(trailingPunctuation, "");
    return { start: match.index, end: match.index + url.length, url };
  }).filter(function isLink(link) {
    return link.url.length > 0;
  });
}

let graphemeSegmenter: Intl.Segmenter | null | undefined;

/** Splits text into user-perceived characters, so a family emoji counts once. */
export function splitGraphemes(text: string): { index: number; segment: string }[] {
  if (graphemeSegmenter === undefined) {
    graphemeSegmenter =
      typeof Intl.Segmenter === "function"
        ? new Intl.Segmenter(undefined, { granularity: "grapheme" })
        : null;
  }
  if (graphemeSegmenter) {
    return Array.from(graphemeSegmenter.segment(text), function toGrapheme(part) {
      return { index: part.index, segment: part.segment };
    });
  }
  const graphemes: { index: number; segment: string }[] = [];
  let index = 0;
  for (const character of text) {
    graphemes.push({ index, segment: character });
    index += character.length;
  }
  return graphemes;
}

/** Counts graphemes, the way Bluesky counts its 300-character limit. */
export function countGraphemes(text: string) {
  return splitGraphemes(text).length;
}

function twitterCodePointWeight(codePoint: number) {
  return twitterSingleWeightRanges.some(function isInRange([start, end]) {
    return codePoint >= start && codePoint <= end;
  })
    ? 1
    : 2;
}

function weighUnits(text: string, method: CountingMethod): WeightedUnit[] {
  const units: WeightedUnit[] = [];
  const links = method === "twitter" || method === "mastodon" ? findLinks(text) : [];
  let linkIndex = 0;
  for (const { index, segment } of splitGraphemes(text)) {
    const link = links[linkIndex];
    if (link && index >= link.start) {
      if (index === link.start)
        units.push({ start: link.start, end: link.end, weight: twitterLinkLength });
      if (index + segment.length >= link.end) linkIndex += 1;
      continue;
    }
    const end = index + segment.length;
    switch (method) {
      case "graphemes":
        units.push({ start: index, end, weight: 1 });
        break;
      case "code-points":
      case "mastodon":
        units.push({ start: index, end, weight: Array.from(segment).length });
        break;
      case "twitter": {
        if (emojiPattern.test(segment)) {
          units.push({ start: index, end, weight: 2 });
          break;
        }
        let weight = 0;
        for (const character of segment)
          weight += twitterCodePointWeight(character.codePointAt(0) ?? 0);
        units.push({ start: index, end, weight });
        break;
      }
    }
  }
  return units;
}

/**
 * Measures text the way a platform does. X weighs most CJK characters and every emoji as two
 * and every link as 23 (the twitter-text rules); Mastodon counts links as 23; Bluesky counts
 * graphemes; the rest count Unicode code points.
 */
export function measureText(
  text: string,
  method: CountingMethod,
  limit = Number.POSITIVE_INFINITY,
): TextMeasure {
  let length = 0;
  let overflowIndex: number | null = null;
  for (const unit of weighUnits(text, method)) {
    length += unit.weight;
    if (overflowIndex === null && length > limit) overflowIndex = unit.start;
  }
  return { length, overflowIndex };
}

/** The X (Twitter) weighted length of text after NFC normalization, checked against 280. */
export function twitterLength(text: string) {
  return measureText(text.normalize("NFC"), "twitter").length;
}
