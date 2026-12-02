import { describe, expect, it } from "vitest";

import {
  formatAspectRatio,
  formatExposureTime,
  formatTagValue,
  readGpsCoordinates,
  summarizeMetadata,
  toJsonSafe,
} from "./describe-metadata";

describe("summarizeMetadata", function () {
  it("collects camera, exposure, and location details", function () {
    const takenAt = new Date("2024-05-01T10:00:00Z");
    const summary = summarizeMetadata({
      ifd0: { Make: "Canon", Model: "Canon EOS R5", Orientation: 6, Software: "Lightroom" },
      exif: {
        ExposureTime: 0.004,
        FNumber: 2.8,
        ISO: 400,
        FocalLength: 35,
        Flash: 16,
        DateTimeOriginal: takenAt,
        LensModel: "RF35mm F1.8",
      },
      gps: {
        GPSLatitude: [40, 30, 36],
        GPSLatitudeRef: "N",
        GPSLongitude: [73, 58, 0],
        GPSLongitudeRef: "W",
        GPSAltitude: 12,
        GPSAltitudeRef: 0,
      },
    });
    expect(summary).toEqual({
      camera: "Canon EOS R5",
      lens: "RF35mm F1.8",
      exposureTime: 0.004,
      aperture: 2.8,
      iso: 400,
      focalLength: 35,
      flashFired: false,
      takenAt,
      software: "Lightroom",
      orientation: 6,
      location: { latitude: 40.51, longitude: -(73 + 58 / 60), altitude: 12 },
    });
  });

  it("joins make and model when the model omits the brand", function () {
    expect(summarizeMetadata({ ifd0: { Make: "Apple", Model: "iPhone 15 Pro" } }).camera).toBe(
      "Apple iPhone 15 Pro",
    );
  });
});

describe("readGpsCoordinates", function () {
  it("ignores missing and null-island coordinates", function () {
    expect(readGpsCoordinates({ GPSLatitude: [1, 0, 0] })).toBeUndefined();
    expect(readGpsCoordinates({ GPSLatitude: [0, 0, 0], GPSLongitude: [0, 0, 0] })).toBeUndefined();
  });
});

describe("formatting", function () {
  it("formats shutter speeds", function () {
    expect(formatExposureTime(1 / 250)).toBe("1/250 s");
    expect(formatExposureTime(2)).toBe("2 s");
  });

  it("names aspect ratios", function () {
    expect(formatAspectRatio(6000, 4000)).toBe("3:2");
    expect(formatAspectRatio(1920, 1080)).toBe("16:9");
    expect(formatAspectRatio(1366, 768)).toBe("≈ 16:9");
    expect(formatAspectRatio(1000, 1777)).toBe("≈ 9:16");
    expect(formatAspectRatio(1850, 1000)).toBe("1.85:1");
    expect(formatAspectRatio(2391, 1000)).toBe("2.39:1");
  });

  it("makes values safe for JSON and display", function () {
    expect(
      toJsonSafe({
        date: new Date("2024-01-02T03:04:05Z"),
        blob: new Uint8Array(100),
        short: new Uint8Array([1, 2]),
      }),
    ).toEqual({ date: "2024-01-02T03:04:05.000Z", blob: "[100 bytes]", short: [1, 2] });
    expect(formatTagValue([1, 0.333_333_333_33])).toBe("1, 0.33333333");
    expect(formatTagValue(new Uint8Array(40))).toBe("40 bytes");
  });
});
