"use client";

import { Text } from "@workspace/ui/components/text";
import { useEffect, useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { ZipEntry } from "./read-zip-directory";
import type { ZipToolMessageKey } from "./zip-tool-messages";

import { BlobImage } from "../../../../../../components/blob-image";
import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosGroupedPane } from "../../../../../../components/ios/ios-grouped-pane";
import { ToolPreviewSurface } from "../../../../../../components/tools/tool-preview-surface";
import { downloadBlob } from "../../../../../../lib/download-blob";
import { getExtension } from "../shared/file-categories";
import { extractZipEntry } from "./read-zip-directory";
import { getPathName } from "./zip-tree";

interface ZipPreviewProps {
  archive: Blob;
  entry: ZipEntry;
  messages: ToolMessages<ZipToolMessageKey>;
  onClose: () => void;
}

type PreviewContent =
  | { kind: "loading" }
  | { kind: "image"; image: Blob }
  | { kind: "text"; text: string }
  | { kind: "unsupported" }
  | { kind: "too-large" }
  | { kind: "error" };

interface LoadedPreview {
  archive: Blob;
  content: PreviewContent;
  entry: ZipEntry;
}

const previewLimit = 20_000_000;
const textPreviewLength = 200_000;
const imageExtensions = new Set(["png", "jpg", "jpeg", "gif", "webp", "avif", "bmp", "ico", "svg"]);
const imageTypes: Readonly<Record<string, string>> = { svg: "image/svg+xml" };

/**
 * Shows an archived image or the start of an archived text file without extracting the rest.
 * A finished preview is kept while Next.js hides the page, so it shows at once when it returns.
 */
export function ZipPreview({ archive, entry, messages, onClose }: ZipPreviewProps) {
  const [loaded, setLoaded] = useState<LoadedPreview>();
  const isLoaded = loaded?.archive === archive && loaded.entry === entry;
  const content: PreviewContent = isLoaded ? loaded.content : { kind: "loading" };
  const name = getPathName(entry.path);
  const headingId = `zip-preview-${entry.localHeaderOffset}`;

  useEffect(
    function loadPreview() {
      if (isLoaded) return;
      let isCurrent = true;
      async function load(): Promise<PreviewContent> {
        if (entry.size > previewLimit) return { kind: "too-large" };
        const extension = getExtension(entry.path);
        const blob = await extractZipEntry(archive, entry);
        if (imageExtensions.has(extension)) {
          return {
            image: new Blob([blob], { type: imageTypes[extension] ?? `image/${extension}` }),
            kind: "image",
          };
        }
        const head = new Uint8Array(await blob.slice(0, textPreviewLength).arrayBuffer());
        if (head.includes(0)) return { kind: "unsupported" };
        return { kind: "text", text: new TextDecoder().decode(head) };
      }
      load()
        .then(function showPreview(preview) {
          if (isCurrent) setLoaded({ archive, content: preview, entry });
          return undefined;
        })
        .catch(function showError() {
          if (isCurrent) setLoaded({ archive, content: { kind: "error" }, entry });
        });
      return function ignorePreview() {
        isCurrent = false;
      };
    },
    [archive, entry, isLoaded],
  );

  async function download() {
    downloadBlob(await extractZipEntry(archive, entry), name);
  }

  return (
    <IosGroupedPane
      heading={name}
      headingId={headingId}
      action={
        <span className="flex gap-2">
          <button
            type="button"
            className={iosChipButtonClassName}
            onClick={function startDownload() {
              void download();
            }}
          >
            {messages.Download}
          </button>
          <button type="button" className={iosChipButtonClassName} onClick={onClose}>
            {messages.Close}
          </button>
        </span>
      }
    >
      {content.kind === "image" ? (
        <ToolPreviewSurface className="max-h-120">
          <BlobImage
            alt={name}
            blob={content.image}
            className="max-h-114 max-w-full object-contain"
          />
        </ToolPreviewSurface>
      ) : content.kind === "text" ? (
        <pre className="max-h-120 overflow-auto rounded-ios-xl bg-ios-grouped-cell px-4 py-3 font-mono text-ios-caption1 whitespace-pre-wrap text-ios-label">
          {content.text}
        </pre>
      ) : (
        <div className="flex min-h-24 items-center justify-center rounded-ios-xl bg-ios-grouped-cell px-4">
          <Text className={content.kind === "error" ? "text-ios-red" : "text-ios-secondary-label"}>
            {content.kind === "loading"
              ? "…"
              : content.kind === "too-large"
                ? messages["This file is too large to preview."]
                : content.kind === "error"
                  ? messages["Something went wrong. Try again."]
                  : messages["There is no preview for this type of file."]}
          </Text>
        </div>
      )}
    </IosGroupedPane>
  );
}
