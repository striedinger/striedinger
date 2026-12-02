import { describe, expect, it } from "vitest";

import {
  formatButtonCss,
  formatButtonTailwind,
  formatGlassCss,
  formatGlassTailwind,
  formatNeoBrutalCss,
  formatNeoBrutalTailwind,
  formatRgba,
  formatSoftUiCss,
  getSoftUiDeclarations,
  type SoftUiOptions,
} from "./css-styles";

const glass = {
  blur: 12,
  border: true,
  borderOpacity: 0.3,
  opacity: 0.2,
  radius: 16,
  saturation: 180,
  shadow: true,
  tint: "#ffffff",
};

const soft: SoftUiOptions = {
  blur: 40,
  color: "#e0e0e0",
  distance: 20,
  intensity: 0.15,
  lightSource: "top-left",
  radius: 50,
  shape: "flat",
};

describe("glass", function () {
  it("writes backdrop filters with the WebKit prefix", function () {
    const css = formatGlassCss(glass);
    expect(css).toContain("background: rgba(255, 255, 255, 0.2);");
    expect(css).toContain("backdrop-filter: blur(12px) saturate(180%);");
    expect(css).toContain("-webkit-backdrop-filter: blur(12px) saturate(180%);");
    expect(css).toContain("border: 1px solid rgba(255, 255, 255, 0.3);");
    expect(formatGlassCss({ ...glass, border: false, shadow: false })).not.toMatch(
      /border:|box-shadow/,
    );
    expect(formatGlassTailwind(glass)).toContain(
      "backdrop-blur-[12px] backdrop-saturate-[180%] border border-white/30",
    );
  });
});

describe("soft UI", function () {
  it("casts dark and light shadows away from the light", function () {
    expect(getSoftUiDeclarations(soft).boxShadow).toBe(
      "20px 20px 40px #bebebe, -20px -20px 40px #ffffff",
    );
    expect(getSoftUiDeclarations({ ...soft, lightSource: "bottom-right" }).boxShadow).toMatch(
      /^-20px -20px/,
    );
  });

  it("insets pressed shapes and shades curved ones", function () {
    expect(getSoftUiDeclarations({ ...soft, shape: "pressed" }).boxShadow).toMatch(
      /^inset .*, inset /,
    );
    expect(getSoftUiDeclarations({ ...soft, shape: "concave" }).background).toMatch(
      /^linear-gradient\(145deg/,
    );
    expect(formatSoftUiCss(soft)).toContain("border-radius: 50px;");
  });
});

describe("neo-brutalism", function () {
  const options = {
    borderColor: "#000000",
    borderWidth: 3,
    radius: 8,
    shadowColor: "#000000",
    shadowX: 6,
    shadowY: 6,
    surface: "#ffde59",
    textColor: "#000000",
  };

  it("lifts on hover and presses into the shadow", function () {
    const css = formatNeoBrutalCss(options);
    expect(css).toContain("box-shadow: 6px 6px 0 0 #000000;");
    expect(css).toContain(".neo-brutal:hover {\n  transform: translate(-2px, -2px);");
    expect(css).toContain(".neo-brutal:active {\n  transform: translate(6px, 6px);");
    expect(formatNeoBrutalTailwind(options)).toContain("shadow-[6px_6px_0_0_#000000]");
  });
});

describe("buttons", function () {
  const button = {
    color: "#007aff",
    fontSize: 16,
    fontWeight: 600,
    paddingX: 20,
    paddingY: 10,
    radius: 12,
    secondColor: "#af52de",
    variant: "solid",
  } as const;

  it("picks readable text and writes every state", function () {
    const css = formatButtonCss(button);
    expect(css).toContain("color: #ffffff;");
    expect(css).toContain(".button:hover");
    expect(css).toContain(".button:active");
    expect(css).toContain(".button:focus-visible");
    expect(formatButtonCss({ ...button, color: "#ffcc00" })).toContain("color: #000000;");
  });

  it("styles each variant differently", function () {
    expect(formatButtonCss({ ...button, variant: "outline" })).toContain(
      "border: 2px solid #007aff;",
    );
    expect(formatButtonCss({ ...button, variant: "gradient" })).toContain(
      "linear-gradient(135deg, #007aff, #af52de)",
    );
    expect(formatButtonTailwind(button)).toContain("hover:[background:");
  });

  it("formats rgba", function () {
    expect(formatRgba("#007aff", 0.5)).toBe("rgba(0, 122, 255, 0.5)");
  });
});
