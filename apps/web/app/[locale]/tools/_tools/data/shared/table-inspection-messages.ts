/** The strings a {@link TableInspectionList} shows. */
export const tableInspectionMessageKeys = [
  "Checks",
  "No structural problems found.",
  "Line {line}",
  "Header",
  "{count} cells; the first row has {expected}.",
  "A quoted field is never closed.",
  "A quote appears inside an unquoted field.",
  "The name “{name}” appears more than once.",
  "1 column has no name.",
  "{count} columns have no name.",
  "Only the first {count} problems of each kind are listed.",
] as const;

export type TableInspectionMessageKey = (typeof tableInspectionMessageKeys)[number];
