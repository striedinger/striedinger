import { render, screen } from "@testing-library/react";
import { Activity } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { BlobImage } from "./blob-image";

afterEach(function restoreUrls() {
  vi.restoreAllMocks();
});

describe("BlobImage", function () {
  it("shows a live object URL again when a hidden page is shown again", function () {
    let createdUrls = 0;
    vi.spyOn(URL, "createObjectURL").mockImplementation(function createUrl() {
      createdUrls += 1;
      return `blob:image/${createdUrls}`;
    });
    const revokeObjectUrl = vi.spyOn(URL, "revokeObjectURL").mockImplementation(function revoke() {
      return undefined;
    });
    const blob = new Blob(["image"], { type: "image/png" });
    const { rerender } = render(
      <Activity mode="visible">
        <BlobImage alt="Preview" blob={blob} />
      </Activity>,
    );

    rerender(
      <Activity mode="hidden">
        <BlobImage alt="Preview" blob={blob} />
      </Activity>,
    );
    expect(revokeObjectUrl).toHaveBeenCalledWith("blob:image/1");
    rerender(
      <Activity mode="visible">
        <BlobImage alt="Preview" blob={blob} />
      </Activity>,
    );

    expect(screen.getByRole("img", { name: "Preview" })).toHaveAttribute("src", "blob:image/2");
  });
});
