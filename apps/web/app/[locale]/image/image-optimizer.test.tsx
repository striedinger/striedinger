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

const labels = new Proxy(
  {},
  {
    get: function readLabel(_target, key) {
      return String(key);
    },
  },
) as ImageOptimizerLabels;

function dropFiles(files: File[]) {
  fireEvent.drop(window, { dataTransfer: { files, types: ["Files"] } });
}

describe("ImageOptimizer", function () {
  afterEach(cleanup);

  it("queues images dropped anywhere on the screen", function () {
    render(<ImageOptimizer aiLabels={aiLabels} labels={labels} locale="en" />);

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
