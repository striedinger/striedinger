export type FrequencyScale = "linear" | "logarithmic";

const lowestLogFrequency = 20;

export function positionToFrequency(position: number, nyquist: number, scale: FrequencyScale) {
  const clamped = Math.min(1, Math.max(0, position));
  if (scale === "linear") return clamped * nyquist;
  return lowestLogFrequency * (nyquist / lowestLogFrequency) ** clamped;
}

export function frequencyToPosition(frequency: number, nyquist: number, scale: FrequencyScale) {
  if (scale === "linear") return Math.min(1, Math.max(0, frequency / nyquist));
  if (frequency <= lowestLogFrequency) return 0;
  return Math.min(
    1,
    Math.log(frequency / lowestLogFrequency) / Math.log(nyquist / lowestLogFrequency),
  );
}

function createLinearTicks(nyquist: number) {
  const rough = nyquist / 5;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const step =
    [1, 2, 5, 10].find(function isWideEnough(multiple) {
      return multiple * magnitude >= rough;
    }) ?? 10;
  const ticks: number[] = [];
  for (let frequency = step * magnitude; frequency < nyquist; frequency += step * magnitude) {
    ticks.push(frequency);
  }
  return ticks;
}

export function axisFrequencies(nyquist: number, scale: FrequencyScale) {
  const candidates =
    scale === "linear"
      ? createLinearTicks(nyquist)
      : [50, 100, 200, 500, 1000, 2000, 5000, 10_000, 20_000];
  return candidates.filter(function fits(frequency) {
    return frequency > 0 && frequency < nyquist;
  });
}

export function formatFrequencyLabel(frequency: number) {
  return frequency >= 1000
    ? `${Number((frequency / 1000).toFixed(1))}k`
    : String(Math.round(frequency));
}
