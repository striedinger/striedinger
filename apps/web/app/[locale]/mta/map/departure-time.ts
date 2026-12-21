import type { SubwayMapLabels } from "./types";

export function formatMinutesAway(
  arrivalSeconds: number,
  nowSeconds: number,
  labels: Pick<SubwayMapLabels, "minutes" | "now">,
): string {
  const minutes = Math.max(0, Math.round((arrivalSeconds - nowSeconds) / 60));
  return minutes === 0 ? labels.now : `${minutes} ${labels.minutes}`;
}
