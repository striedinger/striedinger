export interface SpringState {
  readonly position: number;
  readonly velocity: number;
}

const springResponseSeconds = 0.36;
const springDampingRatio = 0.88;
const stepSeconds = 1 / 240;
const projectionSeconds = 0.16;
const stretchLimitPixels = 70;

const springFrequency = (2 * Math.PI) / springResponseSeconds;
const stiffness = springFrequency ** 2;
const damping = 2 * springDampingRatio * springFrequency;

export function stepSpring(state: SpringState, target: number, seconds: number): SpringState {
  let { position, velocity } = state;
  let remainingSeconds = seconds;
  while (remainingSeconds > 0) {
    const step = Math.min(stepSeconds, remainingSeconds);
    velocity += (stiffness * (target - position) - damping * velocity) * step;
    position += velocity * step;
    remainingSeconds -= step;
  }
  return { position, velocity };
}

export function chooseDetent(
  detents: readonly number[],
  position: number,
  velocity: number,
): number {
  const projectedPosition = position + velocity * projectionSeconds;
  return detents.reduce(function pickNearest(nearest, detent) {
    return Math.abs(detent - projectedPosition) < Math.abs(nearest - projectedPosition)
      ? detent
      : nearest;
  }, detents[0] ?? 0);
}

export function stretchPast(position: number, limit: number): number {
  const excess = position - limit;
  if (excess <= 0) return position;
  return limit + (excess * stretchLimitPixels) / (excess + stretchLimitPixels);
}
