export type CountingMethod = "twitter" | "graphemes" | "code-points" | "mastodon";

interface WeightedUnit {
  readonly end: number;
  readonly start: number;
  readonly weight: number;
}

export interface TextMeasure {
  readonly length: number;
  readonly overflowIndex: number | null;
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

export function findLinks(
  text: string,
): { readonly end: number; readonly start: number; readonly url: string }[] {
  return Array.from(text.matchAll(urlPattern), function trimLink<
    MatchType extends RegExpExecArray,
  >(match: Readonly<MatchType>) {
    const url = match[0].replace(trailingPunctuation, "");
    return { start: match.index, end: match.index + url.length, url };
  }).filter(function isLink(link: {
    readonly start: number;
    readonly end: number;
    readonly url: string;
  }) {
    return link.url.length > 0;
  });
}

let graphemeSegmenter: Intl.Segmenter | null | undefined;

export function splitGraphemes(
  text: string,
): { readonly index: number; readonly segment: string }[] {
  if (graphemeSegmenter === undefined) {
    graphemeSegmenter =
      typeof Intl.Segmenter === "function"
        ? new Intl.Segmenter(undefined, { granularity: "grapheme" })
        : null;
  }
  if (graphemeSegmenter) {
    return Array.from(graphemeSegmenter.segment(text), function toGrapheme<
      PartType extends Intl.SegmentData,
    >(part: Readonly<PartType>) {
      return { index: part.index, segment: part.segment };
    });
  }
  const graphemes: { readonly index: number; readonly segment: string }[] = [];
  let index = 0;
  for (const character of text) {
    graphemes.push({ index, segment: character });
    index += character.length;
  }
  return graphemes;
}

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
