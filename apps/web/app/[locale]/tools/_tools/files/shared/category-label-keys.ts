import type { FileCategory } from "./file-categories";

export const categoryLabelKeys = {
  image: "Image",
  video: "Video",
  audio: "Audio",
  document: "Document",
  archive: "Archive",
  code: "Code",
  text: "Text",
  data: "Data",
  font: "Font",
  executable: "Executable",
  database: "Database",
  other: "Other",
} as const satisfies Record<FileCategory, string>;
