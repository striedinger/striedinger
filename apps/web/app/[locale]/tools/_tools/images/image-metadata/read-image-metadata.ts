import { isRecord } from "../../../../../../lib/values";
import {
  summarizeMetadata,
  type MetadataSegments,
  type MetadataSummary,
} from "./describe-metadata";
import { readImageHeader, type ImageHeader } from "./read-image-header";

export interface ImageMetadata {
  readonly header: ImageHeader;
  readonly height?: number;
  readonly segments: MetadataSegments;
  readonly summary: MetadataSummary;
  readonly width?: number;
}

const headerBytes = 1 << 20;

export async function readImageMetadata(file: File): Promise<ImageMetadata> {
  const header = readImageHeader(new Uint8Array(await file.slice(0, headerBytes).arrayBuffer()));
  const segments = await parseSegments(file);
  const summary = summarizeMetadata(segments);
  let width = header.width ?? toNumber(segments["ifd0"]?.["ImageWidth"]);
  let height = header.height ?? toNumber(segments["ifd0"]?.["ImageHeight"]);
  if (width === undefined || height === undefined) {
    const measured = await measureImage(file);
    width = measured?.width;
    height = measured?.height;
  }
  const isTurned =
    (summary.orientation ?? 1) >= 5 && header.container !== "heic" && header.container !== "avif";
  return {
    header,
    segments,
    summary,
    ...(width !== undefined && height !== undefined
      ? isTurned
        ? { width: height, height: width }
        : { width, height }
      : {}),
  };
}

function toNumber(value: unknown) {
  return typeof value === "number" && value > 0 ? value : undefined;
}

async function parseSegments(file: File): Promise<MetadataSegments> {
  try {
    const { default: exifr } = await import("exifr");
    const output: unknown = await exifr.parse(file, {
      tiff: true,
      ifd1: true,
      exif: true,
      gps: true,
      interop: true,
      xmp: true,
      iptc: true,
      icc: true,
      jfif: true,
      ihdr: true,
      makerNote: false,
      userComment: true,
      multiSegment: true,
      mergeOutput: false,
      translateValues: false,
      reviveValues: true,
    });
    if (!isRecord(output)) return {};
    return Object.fromEntries(
      Object.entries(output).filter(function validSection(
        entry: readonly [string, unknown],
      ): entry is [string, Record<string, unknown>] {
        return isRecord(entry[1]);
      }),
    );
  } catch {
    return {};
  }
}

async function measureImage(file: File) {
  try {
    const bitmap = await createImageBitmap(file);
    const size = { width: bitmap.width, height: bitmap.height };
    bitmap.close();
    return size;
  } catch {
    return measureWithImageElement(file);
  }
}

function measureWithImageElement(file: File) {
  return new Promise<{ readonly height: number; readonly width: number } | undefined>(
    function loadImage(resolve) {
      const url = URL.createObjectURL(file);
      const image = new Image();
      function measuredSize() {
        return image.naturalWidth > 0 && image.naturalHeight > 0
          ? { width: image.naturalWidth, height: image.naturalHeight }
          : undefined;
      }
      image.addEventListener("load", function reportSize() {
        URL.revokeObjectURL(url);
        resolve(measuredSize());
      });
      image.addEventListener("error", function reportFailure() {
        URL.revokeObjectURL(url);
        resolve(measuredSize());
      });
      image.src = url;
    },
  );
}
