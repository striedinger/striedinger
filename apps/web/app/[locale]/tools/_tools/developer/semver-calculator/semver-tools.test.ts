import { describe, expect, it } from "vitest";

import {
  checkVersions,
  compareVersions,
  describeVersion,
  explainRange,
  getBumps,
  sortVersions,
} from "./semver-tools";

describe("semver tools", function () {
  it("parses versions with prerelease and build metadata", function () {
    expect(describeVersion("1.2.3-beta.4+sha.5", false)).toEqual({
      version: "1.2.3-beta.4",
      major: 1,
      minor: 2,
      patch: 3,
      prerelease: "beta.4",
      build: "sha.5",
    });
    expect(describeVersion("1.2", false)).toBeUndefined();
    expect(describeVersion("v1.2.3", false)?.version).toBe("1.2.3");
  });

  it("bumps every release type with an identifier", function () {
    expect(Object.fromEntries(getBumps("1.2.3", "rc", false))).toEqual({
      major: "2.0.0",
      minor: "1.3.0",
      patch: "1.2.4",
      premajor: "2.0.0-rc.0",
      preminor: "1.3.0-rc.0",
      prepatch: "1.2.4-rc.0",
      prerelease: "1.2.4-rc.0",
    });
  });

  it("compares and sorts with prerelease precedence", function () {
    expect(compareVersions("1.0.0-alpha", "1.0.0", false)).toEqual({
      order: -1,
      difference: "major",
    });
    expect(sortVersions(["1.10.0", "1.2.0", "nope", "1.2.0-rc.1"], false, false)).toEqual({
      sorted: ["1.2.0-rc.1", "1.2.0", "1.10.0"],
      invalid: ["nope"],
    });
  });

  it("expands ranges into comparators", function () {
    expect(explainRange("^1.2.3", false, false)).toEqual({
      comparatorSets: [
        [
          { operator: ">=", version: "1.2.3" },
          { operator: "<", version: "2.0.0-0" },
        ],
      ],
      minimum: "1.2.3",
      normalized: ">=1.2.3 <2.0.0-0",
    });
    expect(explainRange("~0.2 || >=3", false, false)?.comparatorSets).toHaveLength(2);
    expect(explainRange("*", false, false)?.comparatorSets).toEqual([
      [{ operator: "", version: "" }],
    ]);
    expect(explainRange(">=x.y.z.w", false, false)).toBeUndefined();
  });

  it("checks versions against a range", function () {
    const check = checkVersions(
      "^1.2.0",
      ["1.2.0", "1.9.9", "2.0.0", "1.5.0-beta.1"],
      false,
      false,
    );
    expect(
      check.results.map(function readSatisfies(result) {
        return result.satisfies;
      }),
    ).toEqual([true, true, false, false]);
    expect(check.highest).toBe("1.9.9");
  });
});
