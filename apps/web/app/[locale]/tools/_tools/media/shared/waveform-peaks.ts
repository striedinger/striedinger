export interface WaveformPeaks {
  readonly maximum: Readonly<Float32Array>;
  readonly minimum: Readonly<Float32Array>;
}

export function computeWaveformPeaks(
  channels: readonly Readonly<Float32Array>[],
  bucketCount: number,
  start = 0,
  end = channels[0]?.length ?? 0,
): WaveformPeaks {
  const minimum = new Float32Array(bucketCount);
  const maximum = new Float32Array(bucketCount);
  const span = Math.max(0, end - start);
  if (span === 0 || bucketCount === 0) return { maximum, minimum };
  for (let bucket = 0; bucket < bucketCount; bucket += 1) {
    const bucketStart = start + Math.floor((bucket * span) / bucketCount);
    const bucketEnd = Math.max(
      bucketStart + 1,
      start + Math.floor(((bucket + 1) * span) / bucketCount),
    );
    let low = 0;
    let high = 0;
    for (const channel of channels) {
      for (let index = bucketStart; index < bucketEnd; index += 1) {
        const value = channel[index] ?? 0;
        if (value < low) low = value;
        else if (value > high) high = value;
      }
    }
    minimum[bucket] = low;
    maximum[bucket] = high;
  }
  return { maximum, minimum };
}
