export interface MergeEntry {
  readonly file: File;
  readonly id: string;
  readonly kind: "pdf" | "image";
  readonly range: string;
  readonly rangeError: string;
  readonly state:
    | { readonly status: "reading" }
    | { readonly status: "locked"; readonly incorrect: boolean }
    | {
        readonly status: "ready";
        readonly bytes: Uint8Array | undefined;
        readonly pageCount: number;
      }
    | { readonly status: "error" };
}
