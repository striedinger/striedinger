export const blankLineFillers = ["braille", "lrm", "dot", "none"] as const;

export type BlankLineFiller = (typeof blankLineFillers)[number];

const hashtagPlacements = ["keep", "end", "comment"] as const;

export type HashtagPlacement = (typeof hashtagPlacements)[number];

export const separatorStyles = ["none", "dots", "blank"] as const;

export type SeparatorStyle = (typeof separatorStyles)[number];

export interface CaptionOptions {
  /** Hashtags never to use, separated by spaces or commas, with or without `#`. */
  bannedHashtags: string;
  blankLine: BlankLineFiller;
  /** Replaces `-`, `*`, and `•` list markers at the start of lines; empty keeps them. */
  bulletEmoji: string;
  dedupeHashtags: boolean;
  /** Tags or phrases to add, one per line or comma: `summer vibes` becomes `#SummerVibes`. */
  extraHashtags: string;
  hashtagLimit: number;
  hashtagPlacement: HashtagPlacement;
  separator: SeparatorStyle;
  trimLines: boolean;
}

export const defaultCaptionOptions: CaptionOptions = {
  bannedHashtags: "",
  blankLine: "braille",
  bulletEmoji: "",
  dedupeHashtags: true,
  extraHashtags: "",
  hashtagLimit: 30,
  hashtagPlacement: "end",
  separator: "none",
  trimLines: true,
};

export interface FormattedCaption {
  caption: string;
  /** The hashtag block for a first comment, when hashtags go there. */
  firstComment: string;
  hashtags: string[];
  /** Tags left out as duplicates, banned, or past the limit. */
  removed: string[];
}

const fillers: Readonly<Record<BlankLineFiller, string>> = {
  braille: "⠀",
  lrm: "‎",
  dot: ".",
  none: "",
};

const hashtagPattern = /(^|[^\p{L}\p{N}_&/#])#([\p{L}\p{N}_]*\p{L}[\p{L}\p{N}_]*)/gu;
const bulletPattern = /^(\s*)[-*•]\s+/u;
const separatorLineCount = 5;

/**
 * Formats a caption so it survives apps that collapse blank lines: empty lines get an
 * invisible character, trailing spaces go, list markers can become emoji, and hashtags are
 * collected, tidied, and moved to the end or to a first comment.
 */
export function formatCaption(text: string, options: CaptionOptions): FormattedCaption {
  let lines = text.replaceAll(/\r\n?/g, "\n").split("\n");
  if (options.trimLines) {
    lines = lines.map(function trimEnd(line) {
      return line.trimEnd();
    });
  }
  if (options.bulletEmoji !== "") {
    lines = lines.map(function replaceBullet(line) {
      return line.replace(bulletPattern, `$1${options.bulletEmoji} `);
    });
  }

  const collected: string[] = [];
  if (options.hashtagPlacement !== "keep") {
    lines = lines.flatMap(function extractHashtags(line) {
      if (!line.includes("#")) return [line];
      const stripped = line
        .replaceAll(hashtagPattern, function collect(_match, before: string, tag: string) {
          collected.push(tag);
          return before;
        })
        .replaceAll(/[ \t]{2,}/g, " ")
        .trimEnd();
      return stripped.trim() === "" && line.trim() !== "" ? [] : [stripped];
    });
  }

  const banned = new Set(
    splitTagList(options.bannedHashtags).map(function normalizeBanned(tag) {
      return tag.toLowerCase();
    }),
  );
  const candidates = [...collected, ...splitTagList(options.extraHashtags).map(toHashtagText)];
  const hashtags: string[] = [];
  const removed: string[] = [];
  const seen = new Set<string>();
  for (const tag of candidates) {
    if (tag === "") continue;
    const key = tag.toLowerCase();
    if (
      banned.has(key) ||
      (options.dedupeHashtags && seen.has(key)) ||
      hashtags.length >= options.hashtagLimit
    ) {
      removed.push(`#${tag}`);
      continue;
    }
    seen.add(key);
    hashtags.push(`#${tag}`);
  }

  while (lines.length > 0 && (lines[0] ?? "").trim() === "") lines.shift();
  while (lines.length > 0 && (lines.at(-1) ?? "").trim() === "") lines.pop();
  const filler = fillers[options.blankLine];
  const body = lines
    .map(function fillBlankLine(line) {
      return line.trim() === "" ? filler : line;
    })
    .join("\n");

  const separatorLine =
    options.separator === "dots" ? "." : options.separator === "blank" ? filler || "⠀" : null;
  const separatorBlock =
    separatorLine === null
      ? ""
      : `${Array.from({ length: separatorLineCount }, function line() {
          return separatorLine;
        }).join("\n")}\n`;
  const tagLine = hashtags.join(" ");

  if (options.hashtagPlacement === "comment") {
    return {
      caption: body,
      firstComment: tagLine ? `${separatorBlock}${tagLine}` : "",
      hashtags,
      removed,
    };
  }
  if (tagLine === "") return { caption: body, firstComment: "", hashtags, removed };
  const gap = separatorBlock === "" ? `\n${filler}\n` : `\n${separatorBlock}`;
  return {
    caption: body === "" ? tagLine : `${body}${gap}${tagLine}`,
    firstComment: "",
    hashtags,
    removed,
  };
}

function splitTagList(list: string) {
  return list
    .split(/[,\n]+/)
    .flatMap(function splitTags(part) {
      const trimmed = part.trim();
      return trimmed.startsWith("#") ? trimmed.split(/\s+/) : [trimmed];
    })
    .map(function stripHash(tag) {
      return tag.trim().replace(/^#+/, "");
    })
    .filter(Boolean);
}

/** Turns a phrase into hashtag text: `summer vibes 2024` → `SummerVibes2024`. */
export function toHashtagText(phrase: string) {
  const words = phrase.match(/[\p{L}\p{N}_]+/gu) ?? [];
  if (words.length === 1) return words.join("");
  return words
    .map(function capitalize(word) {
      return word.charAt(0).toLocaleUpperCase() + word.slice(1);
    })
    .join("");
}
