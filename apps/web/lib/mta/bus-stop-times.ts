type StopTime = readonly [stopId: string, seconds: number];

export function serializeStopTimes(stopTimes: readonly StopTime[]): string {
  const parts = stopTimes.flatMap(function toPart([stopId, seconds]) {
    return stopId !== "" && seconds > 0 ? [`${stopId}:${seconds}`] : [];
  });
  return `;${parts.join(";")};`;
}

export function findStopTime(serialized: string, stopId: string): number | null {
  const label = `;${stopId}:`;
  const start = serialized.indexOf(label);
  if (start === -1) return null;
  const valueStart = start + label.length;
  return Number(serialized.slice(valueStart, serialized.indexOf(";", valueStart)));
}
