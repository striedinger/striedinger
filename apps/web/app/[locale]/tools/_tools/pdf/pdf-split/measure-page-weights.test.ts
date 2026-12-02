import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";

import { measurePageWeights } from "./measure-page-weights";

const onePixelPng = Uint8Array.from(
  atob(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  ),
  function toByte(character) {
    return character.codePointAt(0) ?? 0;
  },
);

describe("measurePageWeights", function () {
  it("reports content sizes and shared images under one id", async function () {
    const document = await PDFDocument.create();
    const image = await document.embedPng(onePixelPng);
    for (let index = 0; index < 2; index += 1) {
      document.addPage().drawImage(image, { x: 0, y: 0, width: 10, height: 10 });
    }
    document.addPage();
    const weights = await measurePageWeights(await document.save());
    const keyLists = weights.map(function listResourceIds(weight) {
      return [...weight.resources.keys()];
    });
    expect(weights).toHaveLength(3);
    expect(weights[0]?.contentBytes).toBeGreaterThan(0);
    expect(keyLists[0]).toHaveLength(1);
    expect(keyLists[1]).toEqual(keyLists[0]);
    expect(keyLists[2]).toEqual([]);
  });
});
