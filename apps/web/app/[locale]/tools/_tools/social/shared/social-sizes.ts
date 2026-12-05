export type SizeLabelKey =
  | "Square Post"
  | "Portrait Post"
  | "Story or Reel"
  | "Post"
  | "Header"
  | "Banner"
  | "Thumbnail"
  | "Channel Banner"
  | "Link Preview"
  | "Cover Photo"
  | "Pin";

export type ZoneLabelKey =
  | "Profile and progress bar"
  | "Reply bar"
  | "Profile photo"
  | "May be cropped"
  | "Video length"
  | "Safe for text and logos"
  | "Tablet"
  | "Desktop"
  | "Visible on phones";

/**
 * An area of a platform's image worth knowing about, as fractions of its width and height:
 * `cover` is hidden by the app's interface, `guide` outlines what stays visible.
 */
export interface SafeZone {
  height: number;
  kind: "cover" | "guide";
  label: ZoneLabelKey;
  shape: "rect" | "circle";
  width: number;
  x: number;
  y: number;
}

export interface SocialSize {
  height: number;
  id: string;
  label: SizeLabelKey;
  /** A brand name, shown as is in every language. */
  platform: string;
  width: number;
  zones: readonly SafeZone[];
}

function zone(
  kind: SafeZone["kind"],
  label: ZoneLabelKey,
  x: number,
  y: number,
  width: number,
  height: number,
  shape: SafeZone["shape"] = "rect",
): SafeZone {
  return { kind, label, x, y, width, height, shape };
}

function centered(
  kind: SafeZone["kind"],
  label: ZoneLabelKey,
  width: number,
  height: number,
  frameWidth: number,
  frameHeight: number,
) {
  return zone(
    kind,
    label,
    (1 - width / frameWidth) / 2,
    (1 - height / frameHeight) / 2,
    width / frameWidth,
    height / frameHeight,
  );
}

/** Every platform size the social image tools export, with the areas their apps cover. */
export const socialSizes: readonly SocialSize[] = [
  {
    id: "instagram-square",
    platform: "Instagram",
    label: "Square Post",
    width: 1080,
    height: 1080,
    zones: [],
  },
  {
    id: "instagram-portrait",
    platform: "Instagram",
    label: "Portrait Post",
    width: 1080,
    height: 1350,
    zones: [centered("guide", "May be cropped", 1012, 1350, 1080, 1350)],
  },
  {
    id: "instagram-story",
    platform: "Instagram",
    label: "Story or Reel",
    width: 1080,
    height: 1920,
    zones: [
      zone("cover", "Profile and progress bar", 0, 0, 1, 250 / 1920),
      zone("cover", "Reply bar", 0, 1 - 340 / 1920, 1, 340 / 1920),
    ],
  },
  { id: "x-post", platform: "X", label: "Post", width: 1600, height: 900, zones: [] },
  {
    id: "x-header",
    platform: "X",
    label: "Header",
    width: 1500,
    height: 500,
    zones: [
      zone("cover", "May be cropped", 0, 0, 1, 60 / 500),
      zone("cover", "May be cropped", 0, 1 - 60 / 500, 1, 60 / 500),
      zone("cover", "Profile photo", 0.02, 0.62, 0.18, 0.54, "circle"),
    ],
  },
  { id: "linkedin-post", platform: "LinkedIn", label: "Post", width: 1200, height: 627, zones: [] },
  {
    id: "linkedin-banner",
    platform: "LinkedIn",
    label: "Banner",
    width: 1584,
    height: 396,
    zones: [zone("cover", "Profile photo", 0.04, 0.45, 0.17, 0.68, "circle")],
  },
  {
    id: "youtube-thumbnail",
    platform: "YouTube",
    label: "Thumbnail",
    width: 1280,
    height: 720,
    zones: [zone("cover", "Video length", 0.86, 0.87, 0.12, 0.08)],
  },
  {
    id: "youtube-banner",
    platform: "YouTube",
    label: "Channel Banner",
    width: 2560,
    height: 1440,
    zones: [
      centered("guide", "Desktop", 2560, 423, 2560, 1440),
      centered("guide", "Tablet", 1855, 423, 2560, 1440),
      centered("guide", "Safe for text and logos", 1235, 338, 2560, 1440),
    ],
  },
  {
    id: "open-graph",
    platform: "Open Graph",
    label: "Link Preview",
    width: 1200,
    height: 630,
    zones: [],
  },
  {
    id: "facebook-cover",
    platform: "Facebook",
    label: "Cover Photo",
    width: 1640,
    height: 624,
    zones: [
      centered("guide", "Visible on phones", 1110, 624, 1640, 624),
      zone("cover", "Profile photo", 0.02, 0.55, 0.13, 0.55, "circle"),
    ],
  },
  {
    id: "pinterest-pin",
    platform: "Pinterest",
    label: "Pin",
    width: 1000,
    height: 1500,
    zones: [],
  },
];

export function findSocialSize(id: string): SocialSize {
  const match = socialSizes.find(function hasId(size) {
    return size.id === id;
  });
  if (match) return match;
  const [firstSize] = socialSizes;
  if (!firstSize) throw new Error("No social sizes are defined.");
  return firstSize;
}
