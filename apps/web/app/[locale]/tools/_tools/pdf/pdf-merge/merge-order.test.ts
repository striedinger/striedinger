import { describe, expect, it } from "vitest";

import { concatenatePageLists, interleavePageLists } from "./merge-order";

function describeOrder(references: ReturnType<typeof interleavePageLists>) {
  return references.map(function label({ fileIndex, pageNumber }) {
    return `${"ABC"[fileIndex]}${pageNumber}`;
  });
}

describe("merge order", function () {
  it("appends files in order", function () {
    expect(describeOrder(concatenatePageLists([[1, 2], [3]]))).toEqual(["A1", "A2", "B3"]);
  });

  it("alternates pages and continues with the longer file", function () {
    expect(describeOrder(interleavePageLists([[1, 2, 3], [1], [1, 2]]))).toEqual([
      "A1",
      "B1",
      "C1",
      "A2",
      "C2",
      "A3",
    ]);
  });

  it("reverses the second file for duplex back sides", function () {
    expect(
      describeOrder(
        interleavePageLists(
          [
            [1, 2, 3],
            [1, 2, 3],
          ],
          true,
        ),
      ),
    ).toEqual(["A1", "B3", "A2", "B2", "A3", "B1"]);
  });
});
