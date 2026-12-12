import type { PreviewErrorCode } from "./types";

export interface OgPreviewLabels {
  readonly button: string;
  readonly checking: string;
  readonly description: string;
  readonly errors: Readonly<Record<PreviewErrorCode, string>>;
  readonly from: string;
  readonly heading: string;
  readonly metadata: string;
  readonly metadataDescription: string;
  readonly openGraph: string;
  readonly previewRegion: string;
  readonly previewing: string;
  readonly security: string;
  readonly twitter: string;
  readonly urlLabel: string;
  readonly urlPlaceholder: string;
}
