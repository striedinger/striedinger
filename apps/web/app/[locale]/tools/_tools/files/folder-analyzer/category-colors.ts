import type { FileCategory } from "../shared/file-categories";

/** The fill each kind of file gets in the treemap and the breakdown bars. */
export const categoryColorClassNames = {
  image: "bg-ios-purple",
  video: "bg-ios-red",
  audio: "bg-ios-orange",
  document: "bg-ios-blue",
  archive: "bg-ios-yellow",
  code: "bg-ios-green",
  text: "bg-ios-green/60",
  data: "bg-ios-blue/60",
  font: "bg-ios-purple/60",
  executable: "bg-ios-red/60",
  database: "bg-ios-orange/60",
  other: "bg-ios-gray",
} as const satisfies Record<FileCategory, string>;
