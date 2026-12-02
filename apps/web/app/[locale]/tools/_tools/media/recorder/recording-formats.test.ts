import { describe, expect, it } from "vitest";

import { getRecordingExtension, pickRecordingFormat } from "./recording-formats";

function supportsOnly(...types: string[]) {
  return function isTypeSupported(mimeType: string) {
    return types.includes(mimeType);
  };
}

describe("pickRecordingFormat", function () {
  it("prefers VP9 WebM when the browser writes WebM", function () {
    expect(
      pickRecordingFormat(
        "video",
        supportsOnly("video/webm;codecs=vp9,opus", "video/webm", "video/mp4"),
      ),
    ).toEqual({ extension: "webm", mimeType: "video/webm;codecs=vp9,opus" });
  });

  it("falls back to MP4 where WebM is unavailable, as in Safari", function () {
    expect(pickRecordingFormat("video", supportsOnly("video/mp4"))).toEqual({
      extension: "mp4",
      mimeType: "video/mp4",
    });
    expect(pickRecordingFormat("audio", supportsOnly("audio/mp4"))).toEqual({
      extension: "m4a",
      mimeType: "audio/mp4",
    });
  });

  it("returns null when nothing known is supported", function () {
    expect(pickRecordingFormat("audio", supportsOnly())).toBeNull();
  });
});

describe("getRecordingExtension", function () {
  it("maps recorded MIME types to file extensions", function () {
    expect(getRecordingExtension("video/mp4;codecs=avc1", "video")).toBe("mp4");
    expect(getRecordingExtension("audio/mp4", "audio")).toBe("m4a");
    expect(getRecordingExtension("audio/webm;codecs=opus", "audio")).toBe("webm");
    expect(getRecordingExtension("video/x-matroska;codecs=avc1", "video")).toBe("mkv");
    expect(getRecordingExtension("", "video")).toBe("mp4");
  });
});
