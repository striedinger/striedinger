export interface MergeEntry {
  file: File;
  id: string;
  kind: "pdf" | "image";
  range: string;
  rangeError: string;
  state:
    | { status: "reading" }
    | { status: "locked"; incorrect: boolean }
    | { status: "ready"; bytes: Uint8Array | undefined; pageCount: number }
    | { status: "error" };
}
