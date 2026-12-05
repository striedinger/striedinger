export const audioExportMessageKeys = [
  "Export",
  "Format",
  "Bit Depth",
  "16-bit",
  "24-bit",
  "32-bit float",
  "Sample Rate",
  "Original",
  "WAV (uncompressed)",
  "M4A (AAC)",
  "WebM (Opus)",
  "Compressed formats appear when this browser can encode them.",
] as const;

export type AudioExportMessageKey = (typeof audioExportMessageKeys)[number];
