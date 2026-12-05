import semver from "semver";

export const bumpTypes = [
  "major",
  "minor",
  "patch",
  "premajor",
  "preminor",
  "prepatch",
  "prerelease",
] as const;

export type BumpType = (typeof bumpTypes)[number];

/** The parts of a version, or `undefined` when it is not valid semantic versioning. */
export function describeVersion(text: string, loose: boolean) {
  const version = semver.parse(text.trim(), { loose });
  if (!version) return undefined;
  return {
    version: version.version,
    major: version.major,
    minor: version.minor,
    patch: version.patch,
    prerelease: version.prerelease.join("."),
    build: version.build.join("."),
  };
}

/** Every next version, with an optional prerelease identifier such as `beta`. */
export function getBumps(text: string, identifier: string, loose: boolean) {
  return bumpTypes.map(function bump(type) {
    const next = semver.inc(text.trim(), type, { loose }, identifier.trim() || undefined);
    return [type, next ?? ""] as const;
  });
}

/** Orders two versions: −1 when the first is lower, 0 when equal, 1 when higher. */
export function compareVersions(first: string, second: string, loose: boolean) {
  const a = semver.parse(first.trim(), { loose });
  const b = semver.parse(second.trim(), { loose });
  if (!a || !b) return undefined;
  return { order: semver.compare(a, b), difference: semver.diff(a, b) };
}

/** Sorts the valid versions in a list and returns the lines that are not versions. */
export function sortVersions(lines: readonly string[], descending: boolean, loose: boolean) {
  const valid: string[] = [];
  const invalid: string[] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (semver.valid(trimmed, { loose })) valid.push(trimmed);
    else invalid.push(trimmed);
  }
  const sorted = descending ? semver.rsort(valid, { loose }) : semver.sort(valid, { loose });
  return { sorted, invalid };
}

export type ComparatorOperator = "" | "=" | "<" | ">" | "<=" | ">=";

export interface RangeExplanation {
  /** Each alternative's comparators; a version satisfies the range if it meets any set. */
  comparatorSets: { operator: ComparatorOperator; version: string }[][];
  minimum: string | undefined;
  normalized: string;
}

/** Expands an npm range into the plain comparators it stands for. */
export function explainRange(range: string, loose: boolean, includePrerelease: boolean) {
  let parsed: semver.Range;
  try {
    parsed = new semver.Range(range.trim() || "*", { loose, includePrerelease });
  } catch {
    return undefined;
  }
  let minimum: string | undefined;
  try {
    minimum = semver.minVersion(parsed)?.version;
  } catch {
    minimum = undefined;
  }
  return {
    comparatorSets: parsed.set.map(function describeSet(comparators) {
      return comparators.map(function describeComparator(comparator) {
        return {
          operator: comparator.operator,
          version: comparator.value === "" ? "" : comparator.semver.version,
        };
      });
    }),
    minimum,
    normalized: parsed.range || "*",
  } satisfies RangeExplanation;
}

/** Which versions satisfy a range, and the highest that does. */
export function checkVersions(
  range: string,
  versions: readonly string[],
  loose: boolean,
  includePrerelease: boolean,
) {
  const options = { loose, includePrerelease };
  const results = versions
    .map(function trimVersion(version) {
      return version.trim();
    })
    .filter(Boolean)
    .map(function checkVersion(version) {
      return {
        version,
        valid: semver.valid(version, { loose }) !== null,
        satisfies: semver.satisfies(version, range.trim() || "*", options),
      };
    });
  const satisfying = results
    .filter(function isSatisfying(result) {
      return result.satisfies;
    })
    .map(function readVersion(result) {
      return result.version;
    });
  return { results, highest: semver.maxSatisfying(satisfying, range.trim() || "*", options) };
}
