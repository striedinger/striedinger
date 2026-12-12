import type * as React from "react";

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { ImageOptimizerLabels } from "./types";

import { ImageOptimizer } from "./image-optimizer";
import { cancelImageOptimizations, optimizeImage } from "./optimize-image";

vi.mock("./optimize-image", function mockOptimizeImage() {
  return {
    cancelImageOptimizations: vi.fn<() => void>(),
    optimizeImage: vi.fn<() => Promise<Blob>>(function neverFinish() {
      return new Promise(function pending() {});
    }),
  };
});

const aiLabels = {
  downloading: "Downloading {percent}",
  failed: "Failed",
  onDevice: "On device",
  retry: "Try Again",
  working: "Working",
};

const labels: ImageOptimizerLabels = {
  closeDescription: "closeDescription",
  copiedAltText: "copiedAltText",
  copyAltText: "copyAltText",
  describe: "describe",
  describeTitle: "describeTitle",
  renamed: "renamed",
  renameTo: "renameTo",
  noTextInImage: "noTextInImage",
  textInImage: "textInImage",
  translateText: "translateText",
  addMore: "addMore",
  avif: "avif",
  autoFormat: "autoFormat",
  autoTarget: "autoTarget",
  balanced: "balanced",
  balancedMode: "balancedMode",
  chooseFiles: "chooseFiles",
  clearAll: "clearAll",
  comparing: "comparing",
  compressing: "compressing",
  compressionMode: "compressionMode",
  decoding: "decoding",
  description: "description",
  dimensionHint: "dimensionHint",
  download: "download",
  downloadAll: "downloadAll",
  dropActive: "dropActive",
  dropPrompt: "dropPrompt",
  error: "error",
  format: "format",
  jpeg: "jpeg",
  losslessMode: "losslessMode",
  maxDimension: "maxDimension",
  originalDimensions: "originalDimensions",
  preparing: "preparing",
  png: "png",
  privacy: "privacy",
  quality: "quality",
  qualityHint: "qualityHint",
  queue: "queue",
  remove: "remove",
  saved: "saved",
  smallerFilesKept: "smallerFilesKept",
  smallestMode: "smallestMode",
  supported: "supported",
  title: "title",
  tooManyFiles: "tooManyFiles",
  unsupported: "unsupported",
  webp: "webp",
};

function dropFiles(files: readonly File[]) {
  fireEvent.drop(window, { dataTransfer: { files, types: ["Files"] } });
}

describe("ImageOptimizer", function () {
  afterEach(cleanup);

  it("queues images dropped anywhere on the screen", function () {
    render(
      (
        <ImageOptimizer aiLabels={aiLabels} labels={labels} locale="en" />
      ) satisfies React.JSX.Element,
    );

    dropFiles([new File(["png"], "photo.png", { type: "image/png" })]);

    expect(screen.getByText("photo.png")).toBeTruthy();
    expect(screen.getByText("addMore")).toBeTruthy();
  });

  it("stops the encode in progress when the image it was for is removed", async function () {
    render(<ImageOptimizer aiLabels={aiLabels} labels={labels} locale="en" />);
    dropFiles([new File(["png"], "photo.png", { type: "image/png" })]);
    await waitFor(function startsEncoding() {
      expect(vi.mocked(optimizeImage)).toHaveBeenCalled();
    });

    fireEvent.click(screen.getByRole("button", { name: "remove photo.png" }));

    expect(vi.mocked(cancelImageOptimizations)).toHaveBeenCalled();
  });
});
