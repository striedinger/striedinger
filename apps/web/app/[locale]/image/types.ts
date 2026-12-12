export type OutputFormat = "auto" | "image/avif" | "image/jpeg" | "image/png" | "image/webp";

export type CompressionMode = "balanced" | "lossless" | "smallest";

type OptimizationStatus = "queued" | "optimizing" | "done" | "error";

export type OptimizationStage = "preparing" | "decoding" | "compressing" | "comparing";

export interface OptimizerItem {
  readonly error?: string;
  readonly file: File;
  readonly id: string;
  readonly output?: Blob;
  readonly outputName?: string;
  readonly progress?: number;
  readonly stage?: OptimizationStage;
  readonly status: OptimizationStatus;
}

export interface ImageOptimizerLabels {
  readonly closeDescription: string;
  readonly copiedAltText: string;
  readonly copyAltText: string;
  readonly describe: string;
  readonly describeTitle: string;
  readonly renamed: string;
  readonly renameTo: string;
  readonly noTextInImage: string;
  readonly textInImage: string;
  readonly translateText: string;
  readonly addMore: string;
  readonly avif: string;
  readonly autoFormat: string;
  readonly autoTarget: string;
  readonly balanced: string;
  readonly balancedMode: string;
  readonly chooseFiles: string;
  readonly clearAll: string;
  readonly comparing: string;
  readonly compressing: string;
  readonly compressionMode: string;
  readonly decoding: string;
  readonly description: string;
  readonly dimensionHint: string;
  readonly download: string;
  readonly downloadAll: string;
  readonly dropActive: string;
  readonly dropPrompt: string;
  readonly error: string;
  readonly format: string;
  readonly jpeg: string;
  readonly losslessMode: string;
  readonly maxDimension: string;
  readonly originalDimensions: string;
  readonly preparing: string;
  readonly png: string;
  readonly privacy: string;
  readonly quality: string;
  readonly qualityHint: string;
  readonly queue: string;
  readonly remove: string;
  readonly saved: string;
  readonly smallerFilesKept: string;
  readonly smallestMode: string;
  readonly supported: string;
  readonly title: string;
  readonly tooManyFiles: string;
  readonly unsupported: string;
  readonly webp: string;
}
