import { describe, expect, it } from "vitest";

import {
  computeStudioLayout,
  getFrameGeometry,
  getGradientLine,
  type StudioLayoutOptions,
} from "./studio-layout";

const options: StudioLayoutOptions = {
  aspect: "auto",
  cornerRadius: 12,
  frame: "none",
  padding: 64,
  scale: 0.8,
};

describe("getFrameGeometry", function () {
  it("puts a browser's title bar above the screenshot and rounds only the bottom of the screen", function () {
    const frame = getFrameGeometry({ width: 1280, height: 800 }, "browser", 12);
    expect(frame.titleBarHeight).toBe(52);
    expect(frame.screen).toEqual({ x: 0, y: 52, width: 1280, height: 800 });
    expect(frame.screenRadius).toEqual({ bottom: 12, top: 0 });
    expect(frame.height).toBe(852);
  });

  it("scales window chrome with retina screenshots", function () {
    expect(getFrameGeometry({ width: 2560, height: 1600 }, "macos", 12).titleBarHeight).toBe(80);
  });

  it("wraps a phone screenshot in a bezel", function () {
    const frame = getFrameGeometry({ width: 1000, height: 2000 }, "phone", 0);
    expect(frame.screen).toMatchObject({ width: 1000, height: 2000 });
    expect(frame.body.width).toBe(1090);
    expect(frame.width).toBeGreaterThan(frame.body.width);
  });

  it("sets a laptop lid on a wider base", function () {
    const frame = getFrameGeometry({ width: 1000, height: 600 }, "laptop", 0);
    expect(frame.body).toEqual({ x: 80, y: 0, width: 1060, height: 690 });
    expect(frame.base).toEqual({ x: 0, y: 690, width: 1220, height: 35 });
    expect(frame.height).toBe(725);
  });
});

describe("computeStudioLayout", function () {
  it("adds padding around the frame in auto mode", function () {
    const layout = computeStudioLayout({ width: 1280, height: 800 }, options);
    expect([layout.width, layout.height]).toEqual([1408, 928]);
    expect([layout.frameX, layout.frameY]).toEqual([64, 64]);
  });

  it("widens or heightens the canvas to the chosen ratio and centers the frame", function () {
    const layout = computeStudioLayout(
      { width: 1000, height: 1000 },
      { ...options, aspect: "16:9", padding: 0, scale: 1 },
    );
    expect(layout.height).toBe(1000);
    expect(layout.width).toBe(1778);
    expect(layout.frameX).toBe(389);
  });

  it("exports the Open Graph size", function () {
    const layout = computeStudioLayout({ width: 1280, height: 800 }, { ...options, aspect: "og" });
    expect(Math.round(layout.width * layout.outputScale)).toBe(1200);
    expect(Math.round(layout.height * layout.outputScale)).toBe(630);
  });
});

describe("getGradientLine", function () {
  it("runs from bottom to top at 0° and left to right at 90°", function () {
    expect(getGradientLine(100, 50, 0)).toMatchObject({ startY: 50, endY: 0 });
    const horizontal = getGradientLine(100, 50, 90);
    expect(horizontal.startX).toBeCloseTo(0);
    expect(horizontal.endX).toBeCloseTo(100);
  });
});
