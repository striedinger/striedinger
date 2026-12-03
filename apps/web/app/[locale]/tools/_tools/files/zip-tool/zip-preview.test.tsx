import { render, screen } from "@testing-library/react";
import { Activity } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { ZipEntry } from "./read-zip-directory";
import type { ZipToolMessageKey } from "./zip-tool-messages";

import { ZipPreview } from "./zip-preview";

const { extractZipEntry } = vi.hoisted(function createExtractor() {
  return { extractZipEntry: vi.fn<(archive: Blob, entry: ZipEntry) => Promise<Blob>>() };
});

vi.mock("./read-zip-directory", function mockReader() {
  return { extractZipEntry };
});

const messages = new Proxy(
  {},
  {
    get(_target, key) {
      return String(key);
    },
  },
) as ToolMessages<ZipToolMessageKey>;

const archive = new Blob(["zip"]);

function createEntry(path: string): ZipEntry {
  return {
    compressedSize: 4,
    encrypted: false,
    isDirectory: false,
    lastModified: 0,
    localHeaderOffset: 0,
    method: 0,
    path,
    size: 4,
    unsafe: false,
  };
}

function renderPreview(entry: ZipEntry, mode: "hidden" | "visible") {
  return (
    <Activity mode={mode}>
      <ZipPreview
        archive={archive}
        entry={entry}
        messages={messages}
        onClose={vi.fn<() => void>()}
      />
    </Activity>
  );
}

describe("ZipPreview", function () {
  afterEach(function restoreSpies() {
    vi.restoreAllMocks();
  });

  it("keeps a finished preview when the page is hidden and shown again", async function () {
    extractZipEntry.mockReset().mockResolvedValue(new Blob(["hello"]));
    const entry = createEntry("notes/readme.txt");
    const view = render(renderPreview(entry, "visible"));
    expect(await screen.findByText("hello")).toBeDefined();

    view.rerender(renderPreview(entry, "hidden"));
    view.rerender(renderPreview(entry, "visible"));

    expect(screen.getByText("hello")).toBeDefined();
    expect(screen.queryByText("…")).toBeNull();
    expect(extractZipEntry).toHaveBeenCalledOnce();
  });

  it("shows an archived image again through a fresh object URL after the page returns", async function () {
    extractZipEntry.mockReset().mockResolvedValue(new Blob(["png"]));
    let created = 0;
    vi.spyOn(URL, "createObjectURL").mockImplementation(function createUrl() {
      created += 1;
      return `blob:image-${created}`;
    });
    const revokeObjectURL = vi
      .spyOn(URL, "revokeObjectURL")
      .mockImplementation(function revokeUrl() {});
    const entry = createEntry("photo.png");
    const view = render(renderPreview(entry, "visible"));
    const image = await screen.findByRole<HTMLImageElement>("img", { name: "photo.png" });
    expect(image.src).toBe("blob:image-1");

    view.rerender(renderPreview(entry, "hidden"));
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:image-1");
    view.rerender(renderPreview(entry, "visible"));

    expect(screen.getByRole<HTMLImageElement>("img", { name: "photo.png" }).src).toBe(
      "blob:image-2",
    );
    expect(extractZipEntry).toHaveBeenCalledOnce();
    view.unmount();
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:image-2");
  });
});
