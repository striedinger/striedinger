export interface PageMetadata {
  readonly canonicalUrl: string;
  readonly description: string;
  readonly image: string;
  readonly siteName: string;
  readonly title: string;
  readonly twitterCard: string;
  readonly twitterDescription: string;
  readonly twitterImage: string;
  readonly twitterTitle: string;
  readonly tags: ReadonlyArray<MetadataTag>;
}

export interface MetadataTag {
  readonly name: string;
  readonly value: string;
}

export type PreviewErrorCode =
  | "invalid-url"
  | "unsafe-url"
  | "unreachable"
  | "not-html"
  | "too-large"
  | "missing-metadata"
  | "rate-limited";

export type PreviewState =
  | { readonly status: "idle"; readonly url: string }
  | { readonly status: "error"; readonly url: string; readonly error: PreviewErrorCode }
  | {
      readonly status: "success";
      readonly url: string;
      readonly durationMilliseconds: number;
      readonly metadata: PageMetadata;
    };
