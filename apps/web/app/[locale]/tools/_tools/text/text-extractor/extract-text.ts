import { getCollator } from "../../../../../../lib/intl-cache";
import { type ReadonlyValue, hasText } from "../../../../../../lib/values";

export const extractionTypes = [
  "url",
  "email",
  "hashtag",
  "mention",
  "number",
  "phone",
  "ip",
  "date",
] as const;

export type ExtractionType = (typeof extractionTypes)[number];

export interface ExtractionOptions {
  readonly includeBareDomains: boolean;
  readonly sort: boolean;
  readonly unique: boolean;
}

export interface ExtractedItem {
  count: number;
  readonly type: ExtractionType;
  readonly value: string;
}

const trailingPunctuation = /[.,;:!?'"”’)\]}>]+$/u;
const urlPattern = /\b(?:https?:\/\/|ftp:\/\/|www\.)[^\s<>"'`]+/giu;
const bareDomainPattern =
  /(?<![\p{L}\p{N}@./:_-])(?:[\p{L}\p{N}](?:[\p{L}\p{N}-]{0,61}[\p{L}\p{N}])?\.)+\p{L}{2,24}(?:\/[^\s<>"'`]*)?(?![\p{L}\p{N}@_-])/giu;
const emailPattern = /(?<![\p{L}\p{N}._%+-])[\p{L}\p{N}._%+-]+@(?:[\p{L}\p{N}-]+\.)+\p{L}{2,}/gu;
const hashtagPattern =
  /(?<![\p{L}\p{N}_&#/])#([\p{L}\p{M}\p{N}_]*[\p{L}\p{M}][\p{L}\p{M}\p{N}_]*)/gu;
const mentionPattern = /(?<![\p{L}\p{N}_.@/])@([\p{L}\p{N}_](?:[\p{L}\p{N}_.]*[\p{L}\p{N}_])?)/gu;
const numberPattern =
  /(?<![\p{L}\p{N}_.,])[-−+]?(?:\d{1,3}(?:([,.'’\u00A0\u202F\u2009])\d{3})(?:\1\d{3})*(?:[.,]\d+)?|\d+(?:[.,]\d+)?)%?(?![\p{L}\p{N}_]|[.,]\d)/gu;
const phonePattern =
  /(?<![\p{L}\p{N}_+])(?:\+\d{1,3}[\s.-]?)?(?:\(\d{1,4}\)[\s.-]?)?\d{1,4}(?:[\s.-]?\d{2,4}){1,5}(?![\p{L}\p{N}_])/gu;
const ipv4Pattern = /(?<![\p{N}.])(?:\d{1,3}\.){3}\d{1,3}(?![\p{N}]|\.\d)/gu;
const ipv6Pattern = /(?<![\p{L}\p{N}:])(?:[0-9a-f]{0,4}:){2,7}[0-9a-f]{0,4}(?![\p{L}\p{N}:])/giu;
const monthNames = String.raw`(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?`;
const datePattern = new RegExp(
  String.raw`(?<![\p{L}\p{N}])(?:\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?|\d{4}/\d{1,2}/\d{1,2}|\d{1,2}[./-]\d{1,2}[./-]\d{2,4}|${monthNames} \d{1,2}(?:st|nd|rd|th)?,? \d{4}|\d{1,2}(?:st|nd|rd|th)? ${monthNames},? \d{4})(?![\p{L}\p{N}])`,
  "giu",
);

function trimUrl(url: string) {
  let trimmed = url.replace(trailingPunctuation, "");
  while (trimmed.endsWith(")") && countOf(trimmed, "(") < countOf(trimmed, ")")) {
    trimmed = trimmed.slice(0, -1);
  }
  const closing = url.slice(trimmed.length).match(/^\)+/u)?.[0] ?? "";
  for (const character of closing) {
    if (countOf(trimmed, "(") > countOf(trimmed, ")")) trimmed += character;
  }
  return trimmed;
}

function countOf(text: string, character: string) {
  return text.split(character).length - 1;
}

function isValidIpv4(address: string) {
  return address.split(".").every(function isOctet(part) {
    return Number(part) <= 255 && (part === "0" || !part.startsWith("0"));
  });
}

function isValidIpv6(address: string) {
  if (!address.includes("::") && address.split(":").length !== 8) return false;
  return URL.canParse(`http://[${address}]/`);
}

function isPlausibleDate(value: string) {
  const iso = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/u.exec(value);
  if (iso)
    return (
      Number(iso[2]) >= 1 && Number(iso[2]) <= 12 && Number(iso[3]) >= 1 && Number(iso[3]) <= 31
    );
  const numeric = /^(\d{1,2})[./-](\d{1,2})[./-]\d{2,4}$/u.exec(value);
  if (numeric) {
    const first = Number(numeric[1]);
    const second = Number(numeric[2]);
    return (
      first >= 1 && second >= 1 && Math.min(first, second) <= 12 && Math.max(first, second) <= 31
    );
  }
  return true;
}

function isPlausiblePhone(value: string) {
  const digits = value.replaceAll(/\D/gu, "").length;
  if (digits < 7 || digits > 15) return false;
  const hasStructure = value.startsWith("+") || value.includes("(") || /[\s.-]/u.test(value);
  if (!hasStructure) return false;
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/u.test(value)) return false;
  if (/^\d{4}[-/.]\d{1,2}[-/.]\d{1,2}$|^\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}$/u.test(value))
    return false;
  return !/^\d{1,3}(?:[ .,]\d{3})+$/u.test(value);
}

function collect(
  text: string,
  pattern: Readonly<RegExp>,
  transform: <InputMatchType extends RegExpExecArray>(
    match: Readonly<InputMatchType>,
  ) => string | undefined,
) {
  const values: string[] = [];
  for (const match of text.matchAll(pattern)) {
    const value = transform(match);
    if (hasText(value)) values.push(value);
  }
  return values;
}

function extractType(text: string, type: ExtractionType, options: ExtractionOptions) {
  switch (type) {
    case "url": {
      const urls = collect(text, urlPattern, function cleanUrl<
        MatchType extends RegExpExecArray,
      >(match: Readonly<MatchType>) {
        return trimUrl(match[0]);
      });
      if (!options.includeBareDomains) return urls;
      const withoutUrls = text.replaceAll(urlPattern, " ").replaceAll(emailPattern, " ");
      return [
        ...urls,
        ...collect(withoutUrls, bareDomainPattern, function cleanDomain<
          MatchType extends RegExpExecArray,
        >(match: Readonly<MatchType>) {
          return /\.\p{N}+$/u.test(match[0]) ? undefined : trimUrl(match[0]);
        }),
      ];
    }
    case "email":
      return collect(text, emailPattern, function cleanEmail<
        MatchType extends RegExpExecArray,
      >(match: Readonly<MatchType>) {
        return match[0].replace(/\.+$/u, "");
      });
    case "hashtag":
      return collect(text, hashtagPattern, function keepHashtag<
        MatchType extends RegExpExecArray,
      >(match: Readonly<MatchType>) {
        return match[0];
      });
    case "mention":
      return collect(text.replaceAll(emailPattern, " "), mentionPattern, function keepMention<
        MatchType extends RegExpExecArray,
      >(match: Readonly<MatchType>) {
        return match[0];
      });
    case "number":
      return collect(text, numberPattern, function keepNumber<
        MatchType extends RegExpExecArray,
      >(match: Readonly<MatchType>) {
        return match[0].replace("−", "-");
      });
    case "phone":
      return collect(text, phonePattern, function keepPhone<
        MatchType extends RegExpExecArray,
      >(match: Readonly<MatchType>) {
        const value = match[0].trim();
        return isPlausiblePhone(value) ? value : undefined;
      });
    case "ip":
      return [
        ...collect(text, ipv4Pattern, function keepIpv4<
          MatchType extends RegExpExecArray,
        >(match: Readonly<MatchType>) {
          return isValidIpv4(match[0]) ? match[0] : undefined;
        }),
        ...collect(text, ipv6Pattern, function keepIpv6<
          MatchType extends RegExpExecArray,
        >(match: Readonly<MatchType>) {
          return isValidIpv6(match[0]) ? match[0] : undefined;
        }),
      ];
    case "date":
      return collect(text, datePattern, function keepDate<
        MatchType extends RegExpExecArray,
      >(match: Readonly<MatchType>) {
        return isPlausibleDate(match[0]) ? match[0] : undefined;
      });
    default:
      throw new RangeError("Unexpected type");
  }
}

function getComparisonKey(type: ExtractionType, value: string) {
  return type === "email" || type === "hashtag" || type === "mention" || type === "ip"
    ? value.toLowerCase()
    : value;
}

export function extractFromText(
  text: string,
  types: readonly ExtractionType[],
  options: ExtractionOptions,
  locale: string,
) {
  const collator = getCollator(locale, { numeric: true, sensitivity: "base" });
  return types.flatMap(function extractGroup(type) {
    const values = extractType(text, type, options);
    let items: ExtractedItem[];
    if (options.unique) {
      const grouped = new Map<string, ExtractedItem>();
      for (const value of values) {
        const key = getComparisonKey(type, value);
        const existing = grouped.get(key);
        if (existing) existing.count += 1;
        else grouped.set(key, { count: 1, type, value });
      }
      items = [...grouped.values()];
    } else {
      items = values.map(function toItem(value) {
        return { count: 1, type, value };
      });
    }
    return options.sort
      ? items.toSorted(function byValue<
          FirstType extends ExtractedItem,
          SecondType extends ExtractedItem,
        >(first: ReadonlyValue<FirstType>, second: ReadonlyValue<SecondType>) {
          return collator.compare(first.value, second.value);
        })
      : items;
  });
}

export function formatExtractedItems(
  items: readonly Readonly<ExtractedItem>[],
  showCounts: boolean,
) {
  return items
    .map(function formatItem(item) {
      return showCounts ? `${item.value}\t${item.count}` : item.value;
    })
    .join("\n");
}
