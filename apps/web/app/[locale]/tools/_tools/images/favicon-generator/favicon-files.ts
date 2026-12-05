/** One PNG the generator writes, with where it goes in the ZIP. */
export interface IconFile {
  /** `maskable` keeps the art inside the safe zone; `opaque` fills transparency, as iOS requires. */
  kind: "standard" | "maskable" | "opaque";
  path: string;
  size: number;
}

export const icoSizes = [16, 32, 48] as const;

export const webIconFiles: readonly IconFile[] = [
  { path: "favicon-16x16.png", size: 16, kind: "standard" },
  { path: "favicon-32x32.png", size: 32, kind: "standard" },
  { path: "favicon-48x48.png", size: 48, kind: "standard" },
  { path: "apple-touch-icon.png", size: 180, kind: "opaque" },
  { path: "android-chrome-192x192.png", size: 192, kind: "standard" },
  { path: "android-chrome-512x512.png", size: 512, kind: "standard" },
  { path: "maskable-icon-512x512.png", size: 512, kind: "maskable" },
];

interface IosIconSlot {
  idiom: "iphone" | "ipad" | "ios-marketing";
  /** Points, such as `20` or `83.5`. */
  points: number;
  scale: 1 | 2 | 3;
}

const iosIconSlots: readonly IosIconSlot[] = [
  { idiom: "iphone", points: 20, scale: 2 },
  { idiom: "iphone", points: 20, scale: 3 },
  { idiom: "iphone", points: 29, scale: 2 },
  { idiom: "iphone", points: 29, scale: 3 },
  { idiom: "iphone", points: 40, scale: 2 },
  { idiom: "iphone", points: 40, scale: 3 },
  { idiom: "iphone", points: 60, scale: 2 },
  { idiom: "iphone", points: 60, scale: 3 },
  { idiom: "ipad", points: 20, scale: 1 },
  { idiom: "ipad", points: 20, scale: 2 },
  { idiom: "ipad", points: 29, scale: 1 },
  { idiom: "ipad", points: 29, scale: 2 },
  { idiom: "ipad", points: 40, scale: 1 },
  { idiom: "ipad", points: 40, scale: 2 },
  { idiom: "ipad", points: 76, scale: 1 },
  { idiom: "ipad", points: 76, scale: 2 },
  { idiom: "ipad", points: 83.5, scale: 2 },
  { idiom: "ios-marketing", points: 1024, scale: 1 },
];

const iosFolder = "ios/AppIcon.appiconset";

function iosFileName(size: number) {
  return `icon-${size}.png`;
}

/** The distinct PNGs an Xcode app icon set needs, from 20 to 1024 pixels. */
export const iosIconFiles: readonly IconFile[] = [
  ...new Set(
    iosIconSlots.map(function toPixels(slot) {
      return slot.points * slot.scale;
    }),
  ),
]
  .toSorted(function bySize(first, second) {
    return first - second;
  })
  .map(function toFile(size) {
    return { path: `${iosFolder}/${iosFileName(size)}`, size, kind: "opaque" as const };
  });

/** The `Contents.json` Xcode reads to place each icon in an app icon set. */
export function createIosContentsJson() {
  return JSON.stringify(
    {
      images: iosIconSlots.map(function describeSlot(slot) {
        return {
          filename: iosFileName(slot.points * slot.scale),
          idiom: slot.idiom,
          scale: `${slot.scale}x`,
          size: `${slot.points}x${slot.points}`,
        };
      }),
      info: { author: "xcode", version: 1 },
    },
    null,
    2,
  );
}

const androidDensities = [
  ["mdpi", 48],
  ["hdpi", 72],
  ["xhdpi", 96],
  ["xxhdpi", 144],
  ["xxxhdpi", 192],
] as const;

/** Legacy Android launcher icons for each screen density, plus the Play Store icon. */
export const androidIconFiles: readonly IconFile[] = [
  ...androidDensities.map(function toFile([density, size]): IconFile {
    return { path: `android/mipmap-${density}/ic_launcher.png`, size, kind: "standard" };
  }),
  { path: "android/playstore-icon.png", size: 512, kind: "opaque" },
];

export interface ManifestOptions {
  backgroundColor: string;
  name: string;
  shortName: string;
  themeColor: string;
}

/** The web app manifest that points browsers at the Android and maskable icons. */
export function createWebManifest({
  backgroundColor,
  name,
  shortName,
  themeColor,
}: ManifestOptions) {
  return JSON.stringify(
    {
      name,
      short_name: shortName || name,
      icons: [
        { src: "/android-chrome-192x192.png", sizes: "192x192", type: "image/png" },
        { src: "/android-chrome-512x512.png", sizes: "512x512", type: "image/png" },
        {
          src: "/maskable-icon-512x512.png",
          sizes: "512x512",
          type: "image/png",
          purpose: "maskable",
        },
      ],
      theme_color: themeColor,
      background_color: backgroundColor,
      display: "standalone",
    },
    null,
    2,
  );
}

/** The `<head>` tags that link every generated icon. */
export function createHeadSnippet({ hasSvg, themeColor }: { hasSvg: boolean; themeColor: string }) {
  return [
    '<link rel="icon" href="/favicon.ico" sizes="48x48">',
    ...(hasSvg ? ['<link rel="icon" href="/favicon.svg" type="image/svg+xml">'] : []),
    '<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png">',
    '<link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png">',
    '<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">',
    '<link rel="manifest" href="/site.webmanifest">',
    `<meta name="theme-color" content="${themeColor}">`,
  ].join("\n");
}
