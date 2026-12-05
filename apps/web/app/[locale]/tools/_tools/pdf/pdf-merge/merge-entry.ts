/** A file in the merge list and how far reading it has come. */
export interface MergeEntry {
  file: File;
  id: string;
  kind: "pdf" | "image";
  /** Which pages to include, such as `1-3, 5`; empty includes all. */
  range: string;
  rangeError: string;
  state:
    | { status: "reading" }
    | { status: "locked"; incorrect: boolean }
    | { status: "ready"; bytes: Uint8Array | undefined; pageCount: number }
    | { status: "error" };
}
