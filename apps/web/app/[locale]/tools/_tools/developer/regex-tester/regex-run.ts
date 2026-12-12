export type RegexMode = "extract" | "match" | "replace" | "split";

export const regexFlags = ["g", "i", "m", "s", "u", "y", "d"] as const;
export type RegexFlag = (typeof regexFlags)[number];

export interface RegexRequest {
  readonly extractGroup: string;
  readonly flags: string;
  readonly mode: RegexMode;
  readonly pattern: string;
  readonly replacement: string;
  readonly sortExtracted: boolean;
  readonly text: string;
  readonly uniqueExtracted: boolean;
}

export interface RegexMatch {
  readonly end: number;
  readonly groups: readonly (string | null)[];
  readonly groupRanges: readonly (readonly [number, number] | null)[] | null;
  readonly index: number;
  readonly named: readonly [string, string | null][];
  readonly value: string;
}

export type RegexResult =
  | {
      readonly status: "ok";
      readonly matches: readonly RegexMatch[];
      readonly matchCount: number;
      readonly output: string | null;
      readonly parts: string[] | null;
      readonly truncated: boolean;
    }
  | { readonly status: "error"; readonly message: string };

const maximumListedMatches = 1_000;
const maximumMatches = 100_000;
const maximumParts = 10_000;

function advanceIndex(text: string, index: number, unicode: boolean) {
  if (!unicode) return index + 1;
  const codePoint = text.codePointAt(index) ?? 0;
  return index + (codePoint > 0xff_ff ? 2 : 1);
}

function toMatch<Match extends RegExpExecArray>(execResult: Readonly<Match>): RegexMatch {
  const indices: readonly (readonly [number, number] | undefined)[] | undefined =
    execResult.indices;
  return {
    end: execResult.index + execResult[0].length,
    groups: (execResult.slice(1) as (string | undefined)[]).map(function normalizeGroup(group) {
      return group ?? null;
    }),
    groupRanges: indices
      ? indices.slice(1).map(function normalizeRange(range: readonly [number, number] | undefined) {
          return range ?? null;
        })
      : null,
    index: execResult.index,
    named: Object.entries((execResult.groups ?? {}) as Record<string, string | undefined>).map(
      function normalizeNamed([name, value]: readonly [string, string | undefined]) {
        return [name, value ?? null];
      },
    ),
    value: execResult[0],
  };
}

function collectMatches(
  input: Readonly<Pick<RegExp, "source" | "flags">>,
  text: string,
  limit: number,
) {
  const regex = new RegExp(input.source, input.flags);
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

function selectGroup<Match extends RegExpExecArray>(match: Readonly<Match>, group: string) {
  if (/^\d+$/u.test(group)) return match[Number(group)];
  return match.groups?.[group];
}

export function runRegex(request: RegexRequest): RegexResult {
  let regex: RegExp;
  try {
    regex = new RegExp(request.pattern, request.flags);
  } catch (error) {
    return { status: "error", message: error instanceof Error ? error.message : String(error) };
  }

  const { matches, count } = collectMatches(regex, request.text, maximumListedMatches);
  const listed = matches.map(function mapToMatch<Match extends RegExpExecArray>(
    entryValue: Readonly<Match>,
  ) {
    return toMatch(entryValue);
  });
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
        .matches.map(function readGroup<Match extends RegExpExecArray>(match: Readonly<Match>) {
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

export function escapeRegex(text: string) {
  return text.replaceAll(/[$()*+./?[\\\]^{|}]/gu, "\\$&");
}
