import type { SizeLabelKey, ZoneLabelKey } from "./social-sizes";

/** The English source strings of every size and zone label, for a tool's message keys. */
export const sizeLabelKeys = [
  "Square Post",
  "Portrait Post",
  "Story or Reel",
  "Post",
  "Header",
  "Banner",
  "Thumbnail",
  "Channel Banner",
  "Link Preview",
  "Cover Photo",
  "Pin",
] as const satisfies readonly SizeLabelKey[];

export const zoneLabelKeys = [
  "Profile and progress bar",
  "Reply bar",
  "Profile photo",
  "May be cropped",
  "Video length",
  "Safe for text and logos",
  "Tablet",
  "Desktop",
  "Visible on phones",
] as const satisfies readonly ZoneLabelKey[];
