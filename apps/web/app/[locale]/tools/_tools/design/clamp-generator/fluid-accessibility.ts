import type { FluidSizeInput } from "../shared/fluid-size";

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
