import type { ColorBlindnessMessageKey } from "./color-blindness-simulator-messages";
import type { VisionType } from "./simulate-color-vision";

export const visionTypeLabels = {
  protanopia: { name: "Protanopia", description: "No red cones" },
  protanomaly: { name: "Protanomaly", description: "Weak red cones" },
  deuteranopia: { name: "Deuteranopia", description: "No green cones" },
  deuteranomaly: { name: "Deuteranomaly", description: "Weak green cones" },
  tritanopia: { name: "Tritanopia", description: "No blue cones" },
  tritanomaly: { name: "Tritanomaly", description: "Weak blue cones" },
  achromatopsia: { name: "Achromatopsia", description: "No color vision" },
  achromatomaly: { name: "Achromatomaly", description: "Faint color vision" },
} as const satisfies Record<
  VisionType,
  { readonly description: ColorBlindnessMessageKey; readonly name: ColorBlindnessMessageKey }
>;
