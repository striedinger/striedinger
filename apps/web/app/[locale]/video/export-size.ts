export type ExportResolution = "original" | "1080" | "720";

const shortEdges = { "1080": 1080, "720": 720 } as const;

const bitratesAt30Fps = { "1080": 6_000_000, "720": 3_000_000 } as const;

const fallbackAudioBitrate = 128_000;

export function listExportResolutions(width: number, height: number): ExportResolution[] {
  const shortEdge = Math.min(width, height);
  return [
    "original",
    ...(["1080", "720"] as const).filter(function isSmaller(resolution) {
      return shortEdges[resolution] < shortEdge;
    }),
  ];
}

export function resolveExportDimensions(
  width: number,
  height: number,
  resolution: ExportResolution,
) {
  if (resolution === "original") return null;
  const scale = shortEdges[resolution] / Math.min(width, height);
  if (scale >= 1) return null;
  return { height: toEven(height * scale), width: toEven(width * scale) };
}

export function resolveExportBitrate(
  resolution: Exclude<ExportResolution, "original">,
  frameRate: number | null,
) {
  const frameRateFactor = frameRate !== null && frameRate > 40 ? 1.5 : 1;
  return Math.round(bitratesAt30Fps[resolution] * frameRateFactor);
}

interface ExportEstimateInput {
  readonly audioBitrate: number | null;
  readonly clipDuration: number;
  readonly duration: number;
  readonly fileSize: number;
  readonly frameRate: number | null;
  readonly hasAudio: boolean;
  readonly resolution: ExportResolution;
}

export function estimateExportBytes({
  audioBitrate,
  clipDuration,
  duration,
  fileSize,
  frameRate,
  hasAudio,
  resolution,
}: ExportEstimateInput) {
  if (resolution === "original" || duration <= 0) {
    return duration > 0 ? (fileSize * clipDuration) / duration : fileSize;
  }
  const audio = hasAudio ? (audioBitrate ?? fallbackAudioBitrate) : 0;
  return ((resolveExportBitrate(resolution, frameRate) + audio) * clipDuration) / 8;
}

function toEven(value: number) {
  return Math.max(2, Math.round(value / 2) * 2);
}
