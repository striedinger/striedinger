import { describe, expect, it } from "vitest";

import { defaultRenameOptions, planRenames, type RenameOptions } from "./rename-files";

const sources = [
  {
    name: "IMG_0001.JPG",
    size: 2_400_000,
    lastModified: new Date(2024, 0, 5, 9, 3, 7).getTime(),
    parent: "Trip",
  },
  { name: "IMG_0002.JPG", size: 512, lastModified: new Date(2024, 0, 6).getTime(), parent: "Trip" },
];

function rename(options: Partial<RenameOptions>) {
  return planRenames(sources, { ...defaultRenameOptions, ...options }).names.map(
    function selectName(entry) {
      return entry.name;
    },
  );
}

describe("planRenames", function () {
  it("expands name, counter, date, size, and parent tokens", function () {
    expect(rename({ pattern: "{parent}-{n}-{date}" })).toEqual([
      "Trip-001-2024-01-05.JPG",
      "Trip-002-2024-01-06.JPG",
    ]);
    expect(rename({ pattern: "{name}_{size}_{time}" })[0]).toBe("IMG_0001_2.4MB_090307.JPG");
    expect(rename({ pattern: "photo {n:1}", counterStart: 10, counterStep: 5 })).toEqual([
      "photo 10.JPG",
      "photo 15.JPG",
    ]);
    expect(rename({ pattern: "{unknown}{ext}" })[0]).toBe("{unknown}JPG.JPG");
  });

  it("finds and replaces text, literally or with a regular expression", function () {
    expect(rename({ find: "img_", replace: "Holiday " })).toEqual([
      "Holiday 0001.JPG",
      "Holiday 0002.JPG",
    ]);
    expect(rename({ find: String.raw`_(\d+)$`, replace: "-$1", useRegex: true })[0]).toBe(
      "IMG-0001.JPG",
    );
    expect(
      planRenames(sources, { ...defaultRenameOptions, find: "(", useRegex: true }).regexError,
    ).toBe(true);
  });

  it("changes case, removes characters, trims, and adds a prefix and suffix", function () {
    expect(rename({ caseMode: "kebab", extensionCase: "lower" })[0]).toBe("img-0001.jpg");
    expect(rename({ removeCharacters: "_0", prefix: "  a ", suffix: "!" })[0]).toBe(
      "  a IMG1!.JPG",
    );
    expect(rename({ caseMode: "title", pattern: "my  trip   photo" })[0]).toBe("My Trip Photo.JPG");
  });

  it("flags duplicate, empty, and invalid names", function () {
    const plan = planRenames(sources, { ...defaultRenameOptions, pattern: "same" });
    expect(
      plan.names.map(function selectIssue(entry) {
        return entry.issue;
      }),
    ).toEqual(["duplicate", "duplicate"]);
    expect(planRenames(sources, { ...defaultRenameOptions, pattern: "" }).names[0]?.issue).toBe(
      "empty",
    );
    expect(
      planRenames(sources, { ...defaultRenameOptions, pattern: "a/{n}" }).names[0]?.issue,
    ).toBe("invalid");
  });
});
