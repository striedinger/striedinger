import type { PDFDocumentProxy } from "pdfjs-dist";

import { act, renderHook } from "@testing-library/react";
import { Activity, type ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

import { usePdfjsDocument } from "./use-pdfjs-document";

const { openPdfjsDocument } = vi.hoisted(function createOpener() {
  return { openPdfjsDocument: vi.fn<(bytes: Uint8Array) => Promise<PDFDocumentProxy>>() };
});

vi.mock("./pdfjs-document", function mockPdfjs() {
  return { openPdfjsDocument };
});

vi.mock("./pdf-thumbnails", function mockThumbnails() {
  return { releasePdfThumbnails: vi.fn<() => void>() };
});

let activityMode: "hidden" | "visible" = "visible";

function PageActivity({ children }: { children: ReactNode }) {
  return <Activity mode={activityMode}>{children}</Activity>;
}

function createDocument() {
  const destroy = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
  return { destroy, document: { loadingTask: { destroy } } as unknown as PDFDocumentProxy };
}

async function settle() {
  await act(async function flushOpening() {
    await Promise.resolve();
  });
}

describe("usePdfjsDocument", function () {
  it("keeps the same open document when the page is hidden and shown again", async function () {
    activityMode = "visible";
    const opened = createDocument();
    openPdfjsDocument.mockReset().mockResolvedValue(opened.document);
    const bytes = new Uint8Array([1]);
    const { rerender, result } = renderHook(usePdfjsDocument, {
      initialProps: bytes,
      wrapper: PageActivity,
    });
    await settle();
    expect(result.current.document).toBe(opened.document);

    activityMode = "hidden";
    rerender(bytes);
    await settle();
    activityMode = "visible";
    rerender(bytes);
    await settle();

    expect(result.current.document).toBe(opened.document);
    expect(opened.destroy).not.toHaveBeenCalled();
    expect(openPdfjsDocument).toHaveBeenCalledOnce();
  });

  it("destroys the previous document when other bytes replace it", async function () {
    activityMode = "visible";
    const first = createDocument();
    const second = createDocument();
    openPdfjsDocument
      .mockReset()
      .mockResolvedValueOnce(first.document)
      .mockResolvedValueOnce(second.document);
    const { rerender, result } = renderHook(usePdfjsDocument, {
      initialProps: new Uint8Array([1]),
      wrapper: PageActivity,
    });
    await settle();

    rerender(new Uint8Array([2]));
    await settle();

    expect(first.destroy).toHaveBeenCalledOnce();
    expect(result.current.document).toBe(second.document);
  });
});
