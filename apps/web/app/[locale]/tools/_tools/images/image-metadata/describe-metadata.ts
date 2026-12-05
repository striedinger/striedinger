/** Parsed metadata grouped by the block it came from, such as `ifd0`, `exif`, `gps`, or `xmp`. */
export type MetadataSegments = Readonly<
  Record<string, Readonly<Record<string, unknown>> | undefined>
>;

export interface GpsCoordinates {
  /** Meters above sea level; negative below it. */
  altitude?: number;
  latitude: number;
  longitude: number;
}

export interface MetadataSummary {
  aperture?: number | undefined;
  artist?: string | undefined;
  camera?: string | undefined;
  colorProfile?: string | undefined;
  copyright?: string | undefined;
  exposureBias?: number | undefined;
  exposureTime?: number | undefined;
  flashFired?: boolean | undefined;
  focalLength?: number | undefined;
  focalLength35?: number | undefined;
  iso?: number | undefined;
  lens?: string | undefined;
  location?: GpsCoordinates | undefined;
  orientation?: number | undefined;
  software?: string | undefined;
  takenAt?: Date | string | undefined;
}

function findValue(segments: MetadataSegments, key: string, names: readonly string[]) {
  for (const name of names) {
    const value = segments[name]?.[key];
    if (value !== undefined && value !== null && value !== "") return value;
  }
  return undefined;
}

function findString(segments: MetadataSegments, key: string, names: readonly string[]) {
  const value = findValue(segments, key, names);
  if (typeof value === "string") return value.trim() || undefined;
  if (Array.isArray(value) && typeof value[0] === "string") return value.join(", ");
  if (value && typeof value === "object" && "value" in value && typeof value.value === "string") {
    return value.value;
  }
  return undefined;
}

function findNumber(segments: MetadataSegments, key: string, names: readonly string[]) {
  const value = findValue(segments, key, names);
  const number = Array.isArray(value) ? Number(value[0]) : Number(value);
  return value === undefined || !Number.isFinite(number) ? undefined : number;
}

const tiffBlocks = ["ifd0", "exif", "xmp", "tiff"] as const;

/** Picks the camera, exposure, date, and location details people look for first. */
export function summarizeMetadata(segments: MetadataSegments): MetadataSummary {
  const make = findString(segments, "Make", tiffBlocks);
  const model = findString(segments, "Model", tiffBlocks);
  const lensModel = findString(segments, "LensModel", ["exif", "aux", "xmp"]);
  const lensMake = findString(segments, "LensMake", ["exif"]);
  const takenAt =
    findValue(segments, "DateTimeOriginal", ["exif", "xmp"]) ??
    findValue(segments, "CreateDate", ["exif", "xmp"]) ??
    findValue(segments, "ModifyDate", ["ifd0", "xmp"]);
  const flash = findNumber(segments, "Flash", ["exif"]);
  const summary: MetadataSummary = {
    camera: joinMakeAndModel(make, model),
    lens:
      lensModel && lensMake && !lensModel.startsWith(lensMake)
        ? `${lensMake} ${lensModel}`
        : lensModel,
    exposureTime: findNumber(segments, "ExposureTime", ["exif", "xmp"]),
    aperture: findNumber(segments, "FNumber", ["exif", "xmp"]),
    iso: findNumber(segments, "ISO", ["exif", "xmp"]),
    focalLength: findNumber(segments, "FocalLength", ["exif", "xmp"]),
    focalLength35: findNumber(segments, "FocalLengthIn35mmFormat", ["exif", "xmp"]),
    exposureBias: findNumber(segments, "ExposureCompensation", ["exif", "xmp"]),
    flashFired: flash === undefined ? undefined : (flash & 1) === 1,
    takenAt: takenAt instanceof Date || typeof takenAt === "string" ? takenAt : undefined,
    software:
      findString(segments, "Software", ["ifd0"]) ?? findString(segments, "CreatorTool", ["xmp"]),
    artist:
      findString(segments, "Artist", ["ifd0"]) ?? findString(segments, "creator", ["dc", "xmp"]),
    copyright:
      findString(segments, "Copyright", ["ifd0"]) ?? findString(segments, "rights", ["dc", "xmp"]),
    orientation: findNumber(segments, "Orientation", ["ifd0"]),
    colorProfile: findString(segments, "ProfileDescription", ["icc"]),
    location: readGpsCoordinates(segments["gps"]),
  };
  return Object.fromEntries(
    Object.entries(summary).filter(function isDefined(entry) {
      return entry[1] !== undefined;
    }),
  ) as MetadataSummary;
}

function joinMakeAndModel(make: string | undefined, model: string | undefined) {
  if (!make) return model;
  if (!model) return make;
  const brand = make.split(/\s/)[0] ?? make;
  return model.toLowerCase().startsWith(brand.toLowerCase()) ? model : `${make} ${model}`;
}

/** Converts EXIF degrees, minutes, and seconds with their N/S/E/W references to decimal degrees. */
export function readGpsCoordinates(gps: Readonly<Record<string, unknown>> | undefined) {
  if (!gps) return undefined;
  const latitude = toDecimalDegrees(gps["GPSLatitude"], gps["GPSLatitudeRef"], "S");
  const longitude = toDecimalDegrees(gps["GPSLongitude"], gps["GPSLongitudeRef"], "W");
  if (latitude === undefined || longitude === undefined) return undefined;
  if (latitude === 0 && longitude === 0) return undefined;
  const coordinates: GpsCoordinates = { latitude, longitude };
  const altitude = Number(gps["GPSAltitude"]);
  if (gps["GPSAltitude"] !== undefined && Number.isFinite(altitude)) {
    coordinates.altitude = gps["GPSAltitudeRef"] === 1 ? -altitude : altitude;
  }
  return coordinates;
}

function toDecimalDegrees(value: unknown, reference: unknown, negativeReference: string) {
  const parts = Array.isArray(value) ? value.map(Number) : [Number(value)];
  if (parts.length === 0 || parts.some(Number.isNaN)) return undefined;
  const [degrees = 0, minutes = 0, seconds = 0] = parts;
  const decimal = degrees + minutes / 60 + seconds / 3600;
  return typeof reference === "string" && reference.toUpperCase().startsWith(negativeReference)
    ? -decimal
    : decimal;
}

/** Formats a shutter speed the way cameras show it, such as `1/250 s` or `2 s`. */
export function formatExposureTime(seconds: number) {
  if (seconds >= 1 || seconds <= 0) return `${Number(seconds.toFixed(1))} s`;
  return `1/${Math.round(1 / seconds)} s`;
}

const namedRatios = [
  [1, 1],
  [5, 4],
  [4, 3],
  [3, 2],
  [16, 10],
  [16, 9],
  [2, 1],
  [21, 9],
] as const;

/** Describes an aspect ratio in small whole numbers, such as `3:2`, or approximately, `≈ 16:9`. */
export function formatAspectRatio(width: number, height: number) {
  const divisor = greatestCommonDivisor(width, height);
  const reducedWidth = width / divisor;
  const reducedHeight = height / divisor;
  if (reducedWidth <= 32 && reducedHeight <= 32) return `${reducedWidth}:${reducedHeight}`;
  const ratio = width / height;
  for (const [long, short] of namedRatios) {
    for (const [ratioWidth, ratioHeight] of [
      [long, short],
      [short, long],
    ] as const) {
      if (Math.abs(ratio / (ratioWidth / ratioHeight) - 1) < 0.01) {
        return `≈ ${ratioWidth}:${ratioHeight}`;
      }
    }
  }
  return ratio >= 1 ? `${ratio.toFixed(2)}:1` : `1:${(1 / ratio).toFixed(2)}`;
}

function greatestCommonDivisor(first: number, second: number): number {
  return second === 0 ? first : greatestCommonDivisor(second, first % second);
}

/** Makes parsed metadata safe for JSON: dates become ISO strings and binary data its size. */
export function toJsonSafe(value: unknown): unknown {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString();
  if (ArrayBuffer.isView(value)) {
    const array = value instanceof Uint8Array ? value : new Uint8Array(value.buffer);
    return array.length <= 32 ? Array.from(array) : `[${array.length} bytes]`;
  }
  if (Array.isArray(value)) return value.map(toJsonSafe);
  if (typeof value === "object" && value !== null) {
    return Object.fromEntries(
      Object.entries(value).map(function convertEntry([key, entry]) {
        return [key, toJsonSafe(entry)];
      }),
    );
  }
  return typeof value === "number" && !Number.isFinite(value) ? null : value;
}

/** Formats any metadata value as one line of text for the full tag list. */
export function formatTagValue(value: unknown): string {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? "" : value.toISOString();
  if (ArrayBuffer.isView(value)) {
    const length = value.byteLength;
    return length <= 16
      ? Array.from(new Uint8Array(value.buffer, value.byteOffset, length)).join(" ")
      : `${length} bytes`;
  }
  if (Array.isArray(value)) return value.map(formatTagValue).join(", ");
  if (typeof value === "number") return String(Number(value.toPrecision(8)));
  if (typeof value === "object" && value !== null) return JSON.stringify(toJsonSafe(value));
  return value === undefined || value === null
    ? ""
    : String(value as string | number | boolean | bigint | symbol);
}
