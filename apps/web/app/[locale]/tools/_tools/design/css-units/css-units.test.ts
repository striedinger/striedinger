import { describe, expect, it } from "vitest";

import {
  convertViewportUnit,
  createSpacingScale,
  fontUnitToPixels,
  formatLength,
  formatSpacingCss,
  formatSpacingTailwindConfig,
  formatSpacingTailwindTheme,
  formatTable,
  parseNumberList,
  pixelsToFontUnit,
  snapToGrid,
  viewportUnitSize,
} from "./css-units";

const fontContext = { rootSize: 16, parentSize: 20 };

describe("font-relative units", function () {
  it("converts to and from pixels", function () {
    expect(fontUnitToPixels(1.5, "rem", fontContext)).toBe(24);
    expect(fontUnitToPixels(2, "em", fontContext)).toBe(40);
    expect(fontUnitToPixels(150, "%", fontContext)).toBe(30);
    expect(fontUnitToPixels(12, "pt", fontContext)).toBe(16);
    expect(pixelsToFontUnit(24, "rem", fontContext)).toBe(1.5);
    expect(pixelsToFontUnit(10, "em", fontContext)).toBe(0.5);
  });
});

describe("viewport units", function () {
  const phone = { width: 390, height: 844, dynamicToolbarHeight: 100, toolbarsVisible: true };

  it("separates small, large, and dynamic heights", function () {
    expect(viewportUnitSize("lvh", phone)).toBe(8.44);
    expect(viewportUnitSize("svh", phone)).toBe(7.44);
    expect(viewportUnitSize("dvh", phone)).toBe(7.44);
    expect(viewportUnitSize("dvh", { ...phone, toolbarsVisible: false })).toBe(8.44);
    expect(viewportUnitSize("vmin", phone)).toBe(3.9);
    expect(viewportUnitSize("vmax", phone)).toBe(8.44);
  });

  it("converts between units", function () {
    expect(convertViewportUnit(50, "vw", "px", phone)).toBe(195);
    expect(convertViewportUnit(195, "px", "vw", phone)).toBe(50);
  });
});

describe("grid snapping", function () {
  it("rounds, floors, and ceils to the grid", function () {
    expect(snapToGrid(13, 8, "round")).toBe(16);
    expect(snapToGrid(13, 8, "floor")).toBe(8);
    expect(snapToGrid(9, 4, "ceil")).toBe(12);
    expect(snapToGrid(13, 0, "round")).toBe(13);
  });

  it("parses loose number lists", function () {
    expect(parseNumberList("13px, 22\n7; abc 1.5")).toEqual([13, 22, 7, 1.5]);
  });
});

describe("spacing scale", function () {
  it("multiplies the base unit", function () {
    const tokens = createSpacingScale(4, [0, 1, 2, 4, 1], "numeric");
    expect(tokens).toEqual([
      { name: "0", pixels: 0 },
      { name: "1", pixels: 4 },
      { name: "2", pixels: 8 },
      { name: "4", pixels: 16 },
    ]);
    expect(formatSpacingCss(tokens, "rem", 16)).toContain("--space-4: 1rem;");
    expect(formatSpacingTailwindTheme(tokens, "px", 16)).toContain("--spacing-2: 8px;");
    expect(formatSpacingTailwindConfig(tokens, "rem", 16)).toContain('"1": "0.25rem",');
  });

  it("names tokens by T-shirt size around md", function () {
    const names = createSpacingScale(8, [0, 0.5, 1, 2, 3, 4], "t-shirt").map(
      function getName(token) {
        return token.name;
      },
    );
    expect(names).toEqual(["0", "xs", "sm", "md", "lg", "xl"]);
  });

  it("writes zero without a unit", function () {
    expect(formatLength(0, "rem", 16)).toBe("0");
    expect(formatLength(0.5, "px", 16)).toBe("0.5px");
  });
});

describe("formatTable", function () {
  it("writes CSV and Markdown", function () {
    expect(formatTable(["a", "b"], [["1", "x,y"]], "csv")).toBe('a,b\n1,"x,y"');
    expect(formatTable(["a"], [["1|2"]], "markdown")).toBe("| a |\n| --- |\n| 1\\|2 |");
  });
});
