import { describe, expect, it } from "vitest";

import {
  resampleChannel,
  samplesToRgba,
  stencilToRgba,
  undoPredictor,
} from "./decode-image-samples";

describe("samplesToRgba", () => {
  it("reads 8-bit RGB", () => {
    const pixels = samplesToRgba({
      bitsPerComponent: 8,
      colorSpace: { kind: "rgb" },
      data: new Uint8Array([255, 0, 0, 0, 0, 255]),
      height: 1,
      width: 2,
    });
    expect([...pixels]).toEqual([255, 0, 0, 255, 0, 0, 255, 255]);
  });

  it("reads padded 1-bit gray rows and honors an inverting decode array", () => {
    const samples = {
      bitsPerComponent: 1 as const,
      colorSpace: { kind: "gray" as const },
      data: new Uint8Array([0b1000_0000, 0b0100_0000]),
      height: 2,
      width: 2,
    };
    expect([...samplesToRgba(samples)].filter((_, index) => index % 4 === 0)).toEqual([
      255, 0, 0, 255,
    ]);
    expect(
      [...samplesToRgba({ ...samples, decode: [1, 0] })].filter((_, index) => index % 4 === 0),
    ).toEqual([0, 255, 255, 0]);
  });

  it("looks up indexed colors and applies alpha", () => {
    const pixels = samplesToRgba(
      {
        bitsPerComponent: 4,
        colorSpace: {
          base: "rgb",
          highest: 1,
          kind: "indexed",
          lookup: new Uint8Array([10, 20, 30, 40, 50, 60]),
        },
        data: new Uint8Array([0x10]),
        height: 1,
        width: 2,
      },
      new Uint8Array([128, 64]),
    );
    expect([...pixels]).toEqual([40, 50, 60, 128, 10, 20, 30, 64]);
  });

  it("converts CMYK", () => {
    const pixels = samplesToRgba({
      bitsPerComponent: 8,
      colorSpace: { kind: "cmyk" },
      data: new Uint8Array([0, 255, 255, 0]),
      height: 1,
      width: 1,
    });
    expect([...pixels]).toEqual([255, 0, 0, 255]);
  });
});

describe("stencilToRgba", () => {
  it("paints where samples are 0 unless inverted", () => {
    const data = new Uint8Array([0b0100_0000]);
    expect([...stencilToRgba(data, 2, 1, false)].filter((_, index) => index % 4 === 3)).toEqual([
      255, 0,
    ]);
    expect([...stencilToRgba(data, 2, 1, true)].filter((_, index) => index % 4 === 3)).toEqual([
      0, 255,
    ]);
  });
});

describe("resampleChannel", () => {
  it("scales by nearest neighbor", () => {
    expect([
      ...resampleChannel(new Uint8Array([1, 2]), { height: 1, width: 2 }, { height: 2, width: 4 }),
    ]).toEqual([1, 1, 2, 2, 1, 1, 2, 2]);
  });
});

describe("undoPredictor", () => {
  it("reverses PNG Sub and Up rows", () => {
    const encoded = new Uint8Array([1, 10, 5, 2, 1, 1]);
    expect(
      undoPredictor(encoded, { bitsPerComponent: 8, colors: 1, columns: 2, predictor: 12 }),
    ).toEqual(new Uint8Array([10, 15, 11, 16]));
  });

  it("reverses TIFF prediction on bytes", () => {
    expect(
      undoPredictor(new Uint8Array([10, 5, 1]), {
        bitsPerComponent: 8,
        colors: 1,
        columns: 3,
        predictor: 2,
      }),
    ).toEqual(new Uint8Array([10, 15, 16]));
  });

  it("declines predictors it cannot reverse", () => {
    expect(
      undoPredictor(new Uint8Array([1]), {
        bitsPerComponent: 4,
        colors: 1,
        columns: 2,
        predictor: 2,
      }),
    ).toBeUndefined();
  });
});
