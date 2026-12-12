import type * as React from "react";

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { PdfToolLabels } from "./types";

import { PdfTool } from "./pdf-tool";

const aiLabels = {
  downloading: "Downloading {percent}",
  failed: "Failed",
  onDevice: "On device",
  retry: "Try Again",
  working: "Working",
};

vi.mock("./pdf-preview", function mockPdfPreview() {
  return { PdfPreview: vi.fn<() => null>().mockReturnValue(null) };
});

const labels: PdfToolLabels = {
  closeSummary: "closeSummary",
  copySummary: "copySummary",
  noText: "noText",
  summarize: "summarize",
  summaryCopied: "summaryCopied",
  summaryTitle: "summaryTitle",
  sameLanguage: "sameLanguage",
  translate: "translate",
  translatedFrom: "translatedFrom",
  translation: "translation",
  translationCopied: "translationCopied",
  copyTranslation: "copyTranslation",
  balanced: "balanced",
  chooseFile: "chooseFile",
  compress: "compress",
  compressionMode: "compressionMode",
  description: "description",
  download: "download",
  dropActive: "dropActive",
  dropPrompt: "dropPrompt",
  enterPassword: "enterPassword",
  fileStaysLocal: "fileStaysLocal",
  incorrectPassword: "incorrectPassword",
  loadingPreview: "loadingPreview",
  lossless: "lossless",
  noSmallerResult: "noSmallerResult",
  open: "open",
  pages: "pages",
  password: "password",
  passwordHelp: "passwordHelp",
  preview: "preview",
  processing: "processing",
  quality: "quality",
  removeLock: "removeLock",
  replaceFile: "replaceFile",
  result: "result",
  saved: "saved",
  smallest: "smallest",
  supported: "supported",
  title: "title",
  unlockComplete: "unlockComplete",
  unsupported: "unsupported",
};

describe("PdfTool", function () {
  afterEach(cleanup);

  it("opens the first PDF dropped on the screen and offers to compress it", function () {
    render(
      (<PdfTool aiLabels={aiLabels} labels={labels} locale="en" />) satisfies React.JSX.Element,
    );
    expect(screen.getByRole("button", { name: "chooseFile" })).toBeTruthy();

    fireEvent.drop(window, {
      dataTransfer: {
        files: [
          new File(["text"], "notes.txt", { type: "text/plain" }),
          new File(["pdf"], "report.pdf", { type: "application/pdf" }),
        ],
        types: ["Files"],
      },
    });

    expect(screen.getByText("report.pdf")).toBeTruthy();
    const compressButton = screen.getByRole("button", { name: "compress" });
    expect(compressButton).toBeEnabled();
    expect(screen.getByRole("button", { name: "replaceFile" })).toBeTruthy();
  });
});
