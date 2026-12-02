import {
  formatHex,
  mixColors,
  parseColor,
  readableTextColor,
  roundTo,
  type Rgba,
} from "../shared/color";

const black: Rgba = { r: 0, g: 0, b: 0, alpha: 1 };

function toColor(hex: string) {
  return parseColor(hex) ?? black;
}

/** `rgba()` for a color at an alpha, with each channel as a byte. */
export function formatRgba(hex: string, alpha: number) {
  const color = toColor(hex);
  const bytes = [color.r, color.g, color.b].map(function toByte(channel) {
    return Math.round(Math.min(1, Math.max(0, channel)) * 255);
  });
  return `rgba(${bytes.join(", ")}, ${String(roundTo(alpha, 2))})`;
}

function px(value: number) {
  const rounded = roundTo(value, 2);
  return rounded === 0 ? "0" : `${String(rounded)}px`;
}

function rule(selector: string, declarations: readonly (string | false)[]) {
  const lines = declarations.filter(Boolean).map(function indent(line) {
    return `  ${String(line)};`;
  });
  return `${selector} {\n${lines.join("\n")}\n}`;
}

function arbitrary(value: string) {
  return value.replaceAll(", ", ",").replaceAll(" ", "_");
}

export interface GlassOptions {
  blur: number;
  border: boolean;
  borderOpacity: number;
  /** Tint opacity, from 0 (clear) to 1 (opaque). */
  opacity: number;
  radius: number;
  /** Backdrop saturation in percent. */
  saturation: number;
  shadow: boolean;
  tint: string;
}

export function formatGlassCss(options: GlassOptions, selector = ".glass") {
  const filter = `blur(${px(options.blur)}) saturate(${String(Math.round(options.saturation))}%)`;
  return rule(selector, [
    `background: ${formatRgba(options.tint, options.opacity)}`,
    `backdrop-filter: ${filter}`,
    `-webkit-backdrop-filter: ${filter}`,
    options.border && `border: 1px solid ${formatRgba("#ffffff", options.borderOpacity)}`,
    `border-radius: ${px(options.radius)}`,
    options.shadow && "box-shadow: 0 8px 32px rgba(0, 0, 0, 0.12)",
  ]);
}

export function formatGlassTailwind(options: GlassOptions) {
  return [
    `bg-[${arbitrary(formatRgba(options.tint, options.opacity))}]`,
    `backdrop-blur-[${px(options.blur)}]`,
    `backdrop-saturate-[${String(Math.round(options.saturation))}%]`,
    options.border && `border border-white/${String(Math.round(options.borderOpacity * 100))}`,
    `rounded-[${px(options.radius)}]`,
    options.shadow && "shadow-[0_8px_32px_rgba(0,0,0,0.12)]",
  ]
    .filter(Boolean)
    .join(" ");
}

export const softShapes = ["flat", "concave", "convex", "pressed"] as const;
export type SoftShape = (typeof softShapes)[number];

export const lightSources = ["top-left", "top-right", "bottom-right", "bottom-left"] as const;
export type LightSource = (typeof lightSources)[number];

export interface SoftUiOptions {
  blur: number;
  color: string;
  distance: number;
  /** How far the shadows move from the surface color, from 0.01 to 0.6. */
  intensity: number;
  lightSource: LightSource;
  radius: number;
  shape: SoftShape;
}

/** Scales each channel by `1 + amount`, which is how soft UI derives its light and dark shadows. */
function adjustLuminance(color: Rgba, amount: number) {
  function scale(channel: number) {
    return Math.min(1, Math.max(0, channel * (1 + amount)));
  }
  return formatHex({ r: scale(color.r), g: scale(color.g), b: scale(color.b), alpha: 1 });
}

export function getSoftUiDeclarations(options: SoftUiOptions) {
  const base = toColor(options.color);
  const dark = adjustLuminance(base, -options.intensity);
  const light = adjustLuminance(base, options.intensity);
  const horizontal = options.lightSource.endsWith("left") ? 1 : -1;
  const vertical = options.lightSource.startsWith("top") ? 1 : -1;
  const x = px(options.distance * horizontal);
  const y = px(options.distance * vertical);
  const negativeX = px(-options.distance * horizontal);
  const negativeY = px(-options.distance * vertical);
  const blur = px(options.blur);
  const inset = options.shape === "pressed" ? "inset " : "";
  const angle = { "top-left": 145, "top-right": 225, "bottom-right": 315, "bottom-left": 45 }[
    options.lightSource
  ];
  const background =
    options.shape === "concave"
      ? `linear-gradient(${String(angle)}deg, ${adjustLuminance(base, -0.1)}, ${adjustLuminance(base, 0.07)})`
      : options.shape === "convex"
        ? `linear-gradient(${String(angle)}deg, ${adjustLuminance(base, 0.07)}, ${adjustLuminance(base, -0.1)})`
        : formatHex({ ...base, alpha: 1 });
  return {
    background,
    borderRadius: px(options.radius),
    boxShadow: `${inset}${x} ${y} ${blur} ${dark}, ${inset}${negativeX} ${negativeY} ${blur} ${light}`,
  };
}

export function formatSoftUiCss(options: SoftUiOptions, selector = ".soft-ui") {
  const declarations = getSoftUiDeclarations(options);
  return rule(selector, [
    `background: ${declarations.background}`,
    `border-radius: ${declarations.borderRadius}`,
    `box-shadow: ${declarations.boxShadow}`,
  ]);
}

export function formatSoftUiTailwind(options: SoftUiOptions) {
  const declarations = getSoftUiDeclarations(options);
  return [
    `bg-[${arbitrary(declarations.background)}]`,
    `rounded-[${declarations.borderRadius}]`,
    `shadow-[${arbitrary(declarations.boxShadow)}]`,
  ].join(" ");
}

export interface NeoBrutalOptions {
  borderColor: string;
  borderWidth: number;
  radius: number;
  shadowColor: string;
  shadowX: number;
  shadowY: number;
  surface: string;
  textColor: string;
}

export function formatNeoBrutalCss(options: NeoBrutalOptions, selector = ".neo-brutal") {
  const shadow = `${px(options.shadowX)} ${px(options.shadowY)} 0 0 ${options.shadowColor}`;
  const lifted = `${px(options.shadowX + 2)} ${px(options.shadowY + 2)} 0 0 ${options.shadowColor}`;
  return [
    rule(selector, [
      `background: ${options.surface}`,
      `color: ${options.textColor}`,
      `border: ${px(options.borderWidth)} solid ${options.borderColor}`,
      `border-radius: ${px(options.radius)}`,
      `box-shadow: ${shadow}`,
      "transition: transform 120ms ease, box-shadow 120ms ease",
    ]),
    rule(`${selector}:hover`, ["transform: translate(-2px, -2px)", `box-shadow: ${lifted}`]),
    rule(`${selector}:active`, [
      `transform: translate(${px(options.shadowX)}, ${px(options.shadowY)})`,
      `box-shadow: 0 0 0 0 ${options.shadowColor}`,
    ]),
  ].join("\n\n");
}

export function formatNeoBrutalTailwind(options: NeoBrutalOptions) {
  const shadow = arbitrary(
    `${px(options.shadowX)} ${px(options.shadowY)} 0 0 ${options.shadowColor}`,
  );
  const lifted = arbitrary(
    `${px(options.shadowX + 2)} ${px(options.shadowY + 2)} 0 0 ${options.shadowColor}`,
  );
  return [
    `bg-[${options.surface}]`,
    `text-[${options.textColor}]`,
    `border-[${px(options.borderWidth)}]`,
    `border-[${options.borderColor}]`,
    `rounded-[${px(options.radius)}]`,
    `shadow-[${shadow}]`,
    "transition",
    "hover:-translate-0.5",
    `hover:shadow-[${lifted}]`,
    `active:translate-x-[${px(options.shadowX)}]`,
    `active:translate-y-[${px(options.shadowY)}]`,
    "active:shadow-none",
  ].join(" ");
}

export const buttonVariants = [
  "solid",
  "outline",
  "soft",
  "ghost",
  "neo-brutal",
  "gradient",
] as const;
export type ButtonVariant = (typeof buttonVariants)[number];

export interface ButtonOptions {
  color: string;
  fontSize: number;
  fontWeight: number;
  paddingX: number;
  paddingY: number;
  radius: number;
  secondColor: string;
  variant: ButtonVariant;
}

interface ButtonStates {
  active: string[];
  base: string[];
  hover: string[];
}

function describeButton(options: ButtonOptions): ButtonStates {
  const color = toColor(options.color);
  const hex = formatHex({ ...color, alpha: 1 });
  const onColor = formatHex(readableTextColor(color));
  const darker = formatHex(mixColors(color, black, 0.12, "oklab"));
  const common = [
    "display: inline-flex",
    "align-items: center",
    "justify-content: center",
    "gap: 0.5em",
    `padding: ${px(options.paddingY)} ${px(options.paddingX)}`,
    `border-radius: ${px(options.radius)}`,
    `font-size: ${px(options.fontSize)}`,
    `font-weight: ${String(options.fontWeight)}`,
    "line-height: 1.2",
    "cursor: pointer",
    "transition: background 150ms ease, transform 100ms ease, box-shadow 150ms ease, filter 150ms ease",
  ];
  switch (options.variant) {
    case "solid":
      return {
        base: [...common, `background: ${hex}`, `color: ${onColor}`, "border: 0"],
        hover: [`background: ${darker}`],
        active: ["transform: scale(0.97)"],
      };
    case "outline":
      return {
        base: [...common, "background: transparent", `color: ${hex}`, `border: 2px solid ${hex}`],
        hover: [`background: ${formatRgba(hex, 0.1)}`],
        active: ["transform: scale(0.97)", `background: ${formatRgba(hex, 0.18)}`],
      };
    case "soft":
      return {
        base: [
          ...common,
          `background: ${formatRgba(hex, 0.15)}`,
          `color: ${formatHex(mixColors(color, black, 0.25, "oklab"))}`,
          "border: 0",
        ],
        hover: [`background: ${formatRgba(hex, 0.24)}`],
        active: ["transform: scale(0.97)"],
      };
    case "ghost":
      return {
        base: [...common, "background: transparent", `color: ${hex}`, "border: 0"],
        hover: [`background: ${formatRgba(hex, 0.1)}`],
        active: ["transform: scale(0.97)"],
      };
    case "neo-brutal":
      return {
        base: [
          ...common,
          `background: ${hex}`,
          `color: ${onColor}`,
          "border: 3px solid #000000",
          "box-shadow: 4px 4px 0 0 #000000",
        ],
        hover: ["transform: translate(-2px, -2px)", "box-shadow: 6px 6px 0 0 #000000"],
        active: ["transform: translate(4px, 4px)", "box-shadow: 0 0 0 0 #000000"],
      };
    case "gradient": {
      const second = formatHex({ ...toColor(options.secondColor), alpha: 1 });
      return {
        base: [
          ...common,
          `background: linear-gradient(135deg, ${hex}, ${second})`,
          `color: ${onColor}`,
          "border: 0",
          `box-shadow: 0 4px 14px ${formatRgba(hex, 0.35)}`,
        ],
        hover: ["filter: brightness(1.08)", `box-shadow: 0 6px 20px ${formatRgba(hex, 0.45)}`],
        active: ["transform: scale(0.97)", "filter: brightness(0.95)"],
      };
    }
  }
}

export function formatButtonCss(options: ButtonOptions, selector = ".button") {
  const states = describeButton(options);
  return [
    rule(selector, states.base),
    rule(`${selector}:hover`, states.hover),
    rule(`${selector}:active`, states.active),
    rule(`${selector}:focus-visible`, [
      `outline: 3px solid ${formatRgba(options.color, 0.5)}`,
      "outline-offset: 2px",
    ]),
  ].join("\n\n");
}

function toTailwindClasses(prefix: string, declarations: readonly string[]) {
  return declarations.map(function toClass(declaration) {
    const separator = declaration.indexOf(":");
    const property = declaration.slice(0, separator).trim();
    const value = declaration.slice(separator + 1).trim();
    return `${prefix}[${property}:${arbitrary(value)}]`;
  });
}

/** The button as Tailwind arbitrary property classes, with hover, active, and focus variants. */
export function formatButtonTailwind(options: ButtonOptions) {
  const states = describeButton(options);
  return [
    ...toTailwindClasses("", states.base),
    ...toTailwindClasses("hover:", states.hover),
    ...toTailwindClasses("active:", states.active),
    `focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-[${arbitrary(formatRgba(options.color, 0.5))}]`,
  ].join(" ");
}
