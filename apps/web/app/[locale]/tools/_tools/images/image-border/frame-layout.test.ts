import { describe, expect, it } from "vitest";

import { defaultFrameSettings, layoutFrame } from "./frame-layout";

const plain = { ...defaultFrameSettings, shadow: false, padding: 0, cornerRadius: 0 };

describe("layoutFrame", function () {
  it("adds the border and padding around the photo and centers it", function () {
    const layout = layoutFrame(
      { width: 400, height: 200 },
      { ...plain, borderWidth: 5, padding: 10 },
    );
    expect(layout.canvas).toEqual({ width: 400 + 20 + 40, height: 200 + 20 + 40 });
    expect(layout.photo).toEqual({ x: 30, y: 30, width: 400, height: 200 });
    expect(layout.outer).toEqual({ x: 20, y: 20, width: 420, height: 220 });
  });

  it("leaves room for the shadow's blur and offset", function () {
    const layout = layoutFrame(
      { width: 100, height: 100 },
      { ...plain, shadow: true, shadowBlur: 10, shadowOffsetX: 0, shadowOffsetY: 5 },
    );
    expect(layout.canvas).toEqual({ width: 120, height: 130 });
  });

  it("extends the canvas to the chosen aspect ratio", function () {
    const layout = layoutFrame({ width: 300, height: 100 }, { ...plain, canvasAspect: "1:1" });
    expect(layout.canvas).toEqual({ width: 300, height: 300 });
    expect(layout.photo.y).toBe(100);
  });

  it("crops a centered square for circles and rounds it fully", function () {
    const layout = layoutFrame({ width: 300, height: 200 }, { ...plain, circle: true });
    expect(layout.sourceCrop).toEqual({ x: 50, y: 0, width: 200, height: 200 });
    expect(layout.photoRadius).toBe(100);
  });
});
