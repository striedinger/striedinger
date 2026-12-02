import type { FluidSizeInput } from "../shared/fluid-size";

/**
 * Checks a fluid size against WCAG 1.4.4 Resize Text. Zooming scales rem and px but not vw, so
 * text can only reach 200% zoom everywhere when the largest size is at most 2.5 times the
 * smallest; and only rem bounds follow the reader's default font size.
 */
export function checkFluidAccessibility(
  input: Pick<FluidSizeInput, "maxSize" | "minSize" | "unit">,
) {
  const lower = Math.min(input.minSize, input.maxSize);
  const upper = Math.max(input.minSize, input.maxSize);
  const ratio = lower > 0 ? upper / lower : Number.POSITIVE_INFINITY;
  return {
    followsFontSettings: input.unit === "rem",
    ratio,
    zoomsTo200Percent: ratio <= 2.5,
  };
}
