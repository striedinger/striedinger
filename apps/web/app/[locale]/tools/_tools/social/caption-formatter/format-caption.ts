export const blankLineFillers = ["braille", "lrm", "dot", "none"] as const;

export type BlankLineFiller = (typeof blankLineFillers)[number];

const hashtagPlacements = ["keep", "end", "comment"] as const;

export type HashtagPlacement = (typeof hashtagPlacements)[number];

export const separatorStyles = ["none", "dots", "blank"] as const;

export type SeparatorStyle = (typeof separatorStyles)[number];

export interface CaptionOptions {
  readonly bannedHashtags: string;
  readonly blankLine: BlankLineFiller;
  readonly bulletEmoji: string;
  readonly dedupeHashtags: boolean;
  readonly extraHashtags: string;
  readonly hashtagLimit: number;
  readonly hashtagPlacement: HashtagPlacement;
  readonly separator: SeparatorStyle;
  readonly trimLines: boolean;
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
  readonly caption: string;
  readonly firstComment: string;
  readonly hashtags: readonly string[];
  readonly removed: readonly string[];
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

export function formatCaption(text: string, options: CaptionOptions): FormattedCaption {
  let lines = text.replaceAll(/\r\n?/gu, "\n").split("\n");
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
        .replaceAll(/[ \t]{2,}/gu, " ")
        .trimEnd();
      return stripped.trim() === "" && line.trim() !== "" ? [] : [stripped];
    });
  }

  const banned = new Set(
    splitTagList(options.bannedHashtags).map(function normalizeBanned(tag) {
      return tag.toLowerCase();
    }),
  );
  const candidates = [
    ...collected,
    ...splitTagList(options.extraHashtags).map(function mapToHashtagText(entryValue) {
      return toHashtagText(entryValue);
    }),
  ];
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
    .split(/[,\n]+/u)
    .flatMap(function splitTags(part) {
      const trimmed = part.trim();
      return trimmed.startsWith("#") ? trimmed.split(/\s+/u) : [trimmed];
    })
    .map(function stripHash(tag) {
      return tag.trim().replace(/^#+/u, "");
    })
    .filter(Boolean);
}

function toHashtagText(phrase: string) {
  const words = phrase.match(/[\p{L}\p{N}_]+/gu) ?? [];
  if (words.length === 1) return words.join("");
  return words
    .map(function capitalize(word) {
      return word.charAt(0).toLocaleUpperCase() + word.slice(1);
    })
    .join("");
}
