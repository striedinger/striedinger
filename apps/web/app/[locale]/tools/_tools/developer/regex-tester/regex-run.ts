export type RegexMode = "extract" | "match" | "replace" | "split";

export const regexFlags = ["g", "i", "m", "s", "u", "y", "d"] as const;
export type RegexFlag = (typeof regexFlags)[number];

export interface RegexRequest {
  /** `0` for the whole match, a group number, or a group name. */
  extractGroup: string;
  flags: string;
  mode: RegexMode;
  pattern: string;
  replacement: string;
  sortExtracted: boolean;
  text: string;
  uniqueExtracted: boolean;
}

export interface RegexMatch {
  end: number;
  groups: (string | null)[];
  /** Start and end of each group, when the `d` flag asks for them. */
  groupRanges: ([number, number] | null)[] | null;
  index: number;
  named: [string, string | null][];
  value: string;
}

export type RegexResult =
  | {
      status: "ok";
      matches: RegexMatch[];
      /** Matches found, which can exceed the matches listed. */
      matchCount: number;
      output: string | null;
      parts: string[] | null;
      truncated: boolean;
    }
  | { status: "error"; message: string };

const maximumListedMatches = 1_000;
const maximumMatches = 100_000;
const maximumParts = 10_000;

function advanceIndex(text: string, index: number, unicode: boolean) {
  if (!unicode) return index + 1;
  const codePoint = text.codePointAt(index) ?? 0;
  return index + (codePoint > 0xff_ff ? 2 : 1);
}

function toMatch(execResult: RegExpExecArray): RegexMatch {
  const indices = (execResult as RegExpExecArray & { indices?: ([number, number] | undefined)[] })
    .indices;
  return {
    end: execResult.index + execResult[0].length,
    groups: (execResult.slice(1) as (string | undefined)[]).map(function normalizeGroup(group) {
      return group ?? null;
    }),
    groupRanges: indices
      ? indices.slice(1).map(function normalizeRange(range) {
          return range ?? null;
        })
      : null,
    index: execResult.index,
    named: Object.entries((execResult.groups ?? {}) as Record<string, string | undefined>).map(
      function normalizeNamed([name, value]) {
        return [name, value ?? null];
      },
    ),
    value: execResult[0],
  };
}

/** Finds matches the way the flags ask: all of them with `g`, otherwise the first. */
function collectMatches(regex: RegExp, text: string, limit: number) {
  const matches: RegExpExecArray[] = [];
  let count = 0;
  if (!regex.global) {
    const match = regex.exec(text);
    return match ? { matches: [match], count: 1 } : { matches, count };
  }
  regex.lastIndex = 0;
  let match = regex.exec(text);
  while (match && count < maximumMatches) {
    count += 1;
    if (matches.length < limit) matches.push(match);
    if (match[0] === "") regex.lastIndex = advanceIndex(text, regex.lastIndex, regex.unicode);
    match = regex.exec(text);
  }
  return { matches, count };
}

function selectGroup(match: RegExpExecArray, group: string) {
  if (/^\d+$/.test(group)) return match[Number(group)];
  return match.groups?.[group];
}

/** Runs a regular expression in one of the tool's modes; errors carry the engine's message. */
export function runRegex(request: RegexRequest): RegexResult {
  let regex: RegExp;
  try {
    regex = new RegExp(request.pattern, request.flags);
  } catch (error) {
    return { status: "error", message: error instanceof Error ? error.message : String(error) };
  }

  const { matches, count } = collectMatches(regex, request.text, maximumListedMatches);
  const listed = matches.map(toMatch);
  let output: string | null = null;
  let parts: string[] | null = null;

  switch (request.mode) {
    case "match":
      break;
    case "replace":
      regex.lastIndex = 0;
      output = request.text.replace(regex, request.replacement);
      break;
    case "split":
      parts = request.text.split(regex, maximumParts);
      break;
    case "extract": {
      const globalRegex = new RegExp(
        regex.source,
        regex.flags.includes("g") ? regex.flags : `${regex.flags}g`,
      );
      const values = collectMatches(globalRegex, request.text, maximumMatches)
        .matches.map(function readGroup(match) {
          return selectGroup(match, request.extractGroup);
        })
        .filter(function isDefined(value): value is string {
          return value !== undefined;
        });
      let extracted = request.uniqueExtracted ? [...new Set(values)] : values;
      if (request.sortExtracted) extracted = extracted.toSorted(new Intl.Collator().compare);
      output = extracted.join("\n");
      break;
    }
  }

  return {
    status: "ok",
    matches: listed,
    matchCount: count,
    output,
    parts,
    truncated: count > listed.length,
  };
}

/** Escapes text so a regular expression matches it literally. */
export function escapeRegex(text: string) {
  return text.replaceAll(/[$()*+./?[\\\]^{|}]/g, "\\$&");
}
