export interface FindOptions {
  readonly caseSensitive: boolean;
  readonly dotAll: boolean;
  readonly multiline: boolean;
  readonly useRegex: boolean;
  readonly wholeWord: boolean;
}

export interface TextMatch {
  readonly end: number;
  readonly groups: readonly (string | undefined)[];
  readonly namedGroups: Readonly<Record<string, string | undefined>> | undefined;
  readonly start: number;
}

type FindResult =
  | { readonly status: "empty" }
  | { readonly message: string; readonly status: "invalid" }
  | { readonly matches: readonly TextMatch[]; readonly status: "found"; readonly total: number };

export interface FindReplaceRequest {
  readonly id: number;
  readonly options: FindOptions;
  readonly preserveCase: boolean;
  readonly query: string;
  readonly replacement: string;
  readonly text: string;
}

export interface FindReplaceReply {
  readonly id: number;
  readonly output: string;
  readonly result: FindResult;
}

export const maximumListedMatches = 5_000;

function escapeRegExp(text: string) {
  return text.replaceAll(/[.*+?^${}()|[\]\\]/gu, String.raw`\$&`);
}

function buildSearchPattern(query: string, options: FindOptions) {
  const source = options.useRegex ? query : escapeRegExp(query);
  const flags = `g${options.caseSensitive ? "" : "i"}${options.multiline ? "m" : ""}${options.dotAll ? "s" : ""}`;
  try {
    const wrapped = options.wholeWord
      ? String.raw`(?<![\p{L}\p{N}_])(?:${source})(?![\p{L}\p{N}_])`
      : source;
    return new RegExp(wrapped, `${flags}u`);
  } catch (error) {
    if (!options.useRegex) throw error;
    return new RegExp(options.wholeWord ? String.raw`\b(?:${source})\b` : source, flags);
  }
}

function findMatches(
  text: string,
  query: string,
  options: FindOptions,
  limit = maximumListedMatches,
): FindResult {
  if (!query) return { status: "empty" };
  let pattern: RegExp;
  try {
    pattern = buildSearchPattern(query, options);
  } catch (error) {
    return { message: error instanceof Error ? error.message : String(error), status: "invalid" };
  }
  const matches: TextMatch[] = [];
  let total = 0;
  for (const match of text.matchAll(pattern)) {
    total += 1;
    if (matches.length < limit) {
      matches.push({
        end: match.index + match[0].length,
        groups: [...match],
        namedGroups: match.groups,
        start: match.index,
      });
    }
  }
  return { matches, status: "found", total };
}

function expandReplacement(template: string, match: TextMatch, text: string) {
  return template.replaceAll(
    /\$(\$|&|`|'|<([^>]*)>|(\d{1,2}))/gu,
    function expandToken(
      token,
      symbol: string,
      name: string | undefined,
      digits: string | undefined,
    ) {
      if (symbol === "$") return "$";
      if (symbol === "&") return match.groups[0] ?? "";
      if (symbol === "`") return text.slice(0, match.start);
      if (symbol === "'") return text.slice(match.end);
      if (name !== undefined) {
        return match.namedGroups ? (match.namedGroups[name] ?? "") : token;
      }
      if (digits !== undefined) {
        const groupCount = match.groups.length - 1;
        let index = Number(digits);
        if (index > groupCount && digits.length === 2) {
          index = Number(digits[0]);
          if (index >= 1 && index <= groupCount)
            return (match.groups[index] ?? "") + digits.slice(1);
        }
        if (index >= 1 && index <= groupCount) return match.groups[index] ?? "";
      }
      return token;
    },
  );
}

function matchCase(replacement: string, original: string) {
  const letters = original.replaceAll(/[^\p{L}]/gu, "");
  if (!letters) return replacement;
  if (letters === letters.toLocaleUpperCase() && letters !== letters.toLocaleLowerCase()) {
    return replacement.toLocaleUpperCase();
  }
  if (letters === letters.toLocaleLowerCase()) return replacement.toLocaleLowerCase();
  const first = letters.charAt(0);
  if (
    first === first.toLocaleUpperCase() &&
    letters.slice(1) === letters.slice(1).toLocaleLowerCase()
  ) {
    return replacement.charAt(0).toLocaleUpperCase() + replacement.slice(1).toLocaleLowerCase();
  }
  return replacement;
}

export interface ReplaceSettings {
  readonly preserveCase: boolean;
  readonly replacement: string;
  readonly useRegex: boolean;
}

function getReplacementText(match: TextMatch, text: string, settings: ReplaceSettings) {
  const expanded = settings.useRegex
    ? expandReplacement(settings.replacement, match, text)
    : settings.replacement;
  return settings.preserveCase ? matchCase(expanded, match.groups[0] ?? "") : expanded;
}

export function replaceMatches(
  text: string,
  matches: readonly TextMatch[],
  settings: ReplaceSettings,
) {
  let result = "";
  let cursor = 0;
  for (const match of matches) {
    result += text.slice(cursor, match.start) + getReplacementText(match, text, settings);
    cursor = match.end;
  }
  return result + text.slice(cursor);
}

export function runFindReplace(request: FindReplaceRequest): FindReplaceReply {
  const all = findMatches(request.text, request.query, request.options, Number.POSITIVE_INFINITY);
  if (all.status !== "found") return { id: request.id, output: request.text, result: all };
  const output = replaceMatches(request.text, all.matches, {
    preserveCase: request.preserveCase,
    replacement: request.replacement,
    useRegex: request.options.useRegex,
  });
  return {
    id: request.id,
    output,
    result: {
      matches: all.matches.slice(0, maximumListedMatches),
      status: "found",
      total: all.total,
    },
  };
}
