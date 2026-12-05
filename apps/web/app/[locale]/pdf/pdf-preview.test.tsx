import { render, screen, waitFor } from "@testing-library/react";
import { Activity } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { PdfToolLabels } from "./types";

import { PdfPreview } from "./pdf-preview";

const mocks = vi.hoisted(function createPdfMocks() {
  return {
    getDocument: vi.fn<() => { promise: Promise<unknown>; destroy: () => Promise<void> }>(),
    destroy: vi.fn<() => Promise<void>>(async function destroy() {}),
  };
});
vi.mock("pdfjs-dist/legacy/build/pdf.mjs", function mockPdfjs() {
  return { GlobalWorkerOptions: {}, getDocument: mocks.getDocument, version: "test" };
});

function getLetterViewport() {
  return { height: 792, width: 612 };
}

describe("PDF preview resources", function () {
  beforeEach(function resetMocks() {
    vi.clearAllMocks();
  });

  afterEach(function restoreGlobals() {
    vi.unstubAllGlobals();
  });

  it("keeps the open document when the page is hidden and shown again", async function () {
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        observe() {}
        disconnect() {}
      },
    );
    const page = {
      cleanup: vi.fn<() => void>(),
      getViewport: getLetterViewport,
    };
    const document = {
      getPage: vi.fn<() => Promise<typeof page>>().mockResolvedValue(page),
      loadingTask: { destroy: mocks.destroy },
      numPages: 3,
    };
    mocks.getDocument.mockReturnValue({
      promise: Promise.resolve(document),
      destroy: mocks.destroy,
    });
    const file = new File(["pdf"], "test.pdf");
    Object.defineProperty(file, "arrayBuffer", {
      value: function readFile() {
        return Promise.resolve(new ArrayBuffer(file.size));
      },
    });
    const onPasswordResult = vi.fn<(requiresPassword: boolean, isValid: boolean) => void>();
    const labels = { loadingPreview: "Loading", pages: "pages", preview: "Preview" };
    function renderPreview(mode: "hidden" | "visible") {
      return (
        <Activity mode={mode}>
          <PdfPreview
            file={file}
            labels={labels as PdfToolLabels}
            password=""
            onPasswordResult={onPasswordResult}
          />
        </Activity>
      );
    }
    const view = render(renderPreview("visible"));
    expect(await screen.findByText("3 pages")).toBeDefined();

    view.rerender(renderPreview("hidden"));
    view.rerender(renderPreview("visible"));

    expect(screen.getByText("3 pages")).toBeDefined();
    expect(screen.queryByText("Loading")).toBeNull();
    await Promise.resolve();
    expect(mocks.getDocument).toHaveBeenCalledOnce();
    expect(mocks.destroy).not.toHaveBeenCalled();
    expect(onPasswordResult).toHaveBeenCalledOnce();
  });

  it("destroys a loading worker when the preview unmounts before opening finishes", async function () {
    mocks.getDocument.mockReturnValue({
      promise: new Promise(function pending() {}),
      destroy: mocks.destroy,
    });
    const file = new File(["pdf"], "test.pdf");
    Object.defineProperty(file, "arrayBuffer", {
      value: function readFile() {
        return Promise.resolve(new ArrayBuffer(file.size));
      },
    });
    const view = render(
      <PdfPreview
        file={file}
        labels={{} as PdfToolLabels}
        password=""
        onPasswordResult={vi.fn<(requiresPassword: boolean, isValid: boolean) => void>()}
      />,
    );
    await waitFor(function startsLoading() {
      expect(mocks.getDocument).toHaveBeenCalled();
    });
    view.unmount();
    expect(mocks.destroy).toHaveBeenCalled();
  });

  it("does not create a worker when unmounted during the file read", async function () {
    const file = new File(["pdf"], "test.pdf");
    const pending = Promise.withResolvers<ArrayBuffer>();
    Object.defineProperty(file, "arrayBuffer", {
      value: function readFile() {
        return pending.promise;
      },
    });
    const view = render(
      <PdfPreview
        file={file}
        labels={{} as PdfToolLabels}
        password=""
        onPasswordResult={vi.fn<(requiresPassword: boolean, isValid: boolean) => void>()}
      />,
    );
    view.unmount();
    pending.resolve(new ArrayBuffer(3));
    await pending.promise;
    await Promise.resolve();
    expect(mocks.getDocument).not.toHaveBeenCalled();
  });
});
