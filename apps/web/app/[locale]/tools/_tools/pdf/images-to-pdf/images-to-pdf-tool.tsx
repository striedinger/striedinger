"use client";

/* oxlint-disable no-await-in-loop -- Images are decoded one at a time to bound memory. */

import { PhotoIcon } from "@workspace/icons/photo-icon";
import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useEffect, useRef, useState, type SyntheticEvent } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { ImagesToPdfMessageKey } from "./images-to-pdf-messages";
import type { PreparedImage } from "./prepare-image";

import { iosFilledButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosFileDropZone } from "../../../../../../components/ios/ios-file-drop-zone";
import { IosFloatingActionBar } from "../../../../../../components/ios/ios-floating-action-bar";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolFileButton } from "../../../../../../components/tools/tool-file-button";
import { ToolFilePicker } from "../../../../../../components/tools/tool-file-picker";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { downloadBlob } from "../../../../../../lib/download-blob";
import { formatBytes } from "../../../../../../lib/format-bytes";
import { createPdfBlob } from "../shared/assemble-pdf";
import { moveItem } from "../shared/move-item";
import { OrderedFileRow } from "../shared/ordered-file-row";
import { buildImagesPdf } from "./build-images-pdf";
import {
  ImagesToPdfOptions,
  marginChoices,
  type ImagesToPdfSettings,
} from "./images-to-pdf-options";
import { acceptedImageTypes, isSupportedImage, prepareImage } from "./prepare-image";

interface ImagesToPdfToolProps {
  messages: ToolMessages<ImagesToPdfMessageKey>;
}

interface ImageItem {
  file: File;
  id: string;
  previewUrl: string;
}

const defaultSettings: ImagesToPdfSettings = {
  compress: false,
  fileName: "images",
  fit: "fit",
  margin: "none",
  orientation: "auto",
  pageSize: "A4",
  quality: 80,
};

function hideBrokenPreview(event: SyntheticEvent<HTMLImageElement>) {
  event.currentTarget.hidden = true;
}

export function ImagesToPdfTool({ messages }: ImagesToPdfToolProps) {
  const [items, setItems] = useState<ImageItem[]>([]);
  const [settings, setSettings] = useState(defaultSettings);
  const [draggedIndex, setDraggedIndex] = useState<number>();
  const [dropIndex, setDropIndex] = useState<number>();
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const previewUrlsRef = useRef(new Set<string>());

  useEffect(function revokePreviewsOnUnmount() {
    const previewUrls = previewUrlsRef.current;
    return function revokePreviews() {
      for (const url of previewUrls) URL.revokeObjectURL(url);
      previewUrls.clear();
    };
  }, []);

  function addFiles(files: File[]) {
    const images = files.filter(isSupportedImage);
    if (images.length === 0) return;
    setError("");
    setItems(function append(current) {
      return [
        ...current,
        ...images.map(function createItem(file) {
          const previewUrl = URL.createObjectURL(file);
          previewUrlsRef.current.add(previewUrl);
          return { file, id: crypto.randomUUID(), previewUrl };
        }),
      ];
    });
  }

  function removeItem(item: ImageItem) {
    URL.revokeObjectURL(item.previewUrl);
    previewUrlsRef.current.delete(item.previewUrl);
    setItems(function remove(current) {
      return current.filter(function keep(candidate) {
        return candidate.id !== item.id;
      });
    });
  }

  async function createPdf() {
    if (items.length === 0 || progress) return;
    setError("");
    const prepared: PreparedImage[] = [];
    try {
      for (const [index, item] of items.entries()) {
        setProgress(
          formatMessage(messages["Preparing image {current} of {total}…"], {
            current: index + 1,
            total: items.length,
          }),
        );
        try {
          prepared.push(
            await prepareImage(item.file, settings.compress ? settings.quality / 100 : undefined),
          );
        } catch {
          setError(
            formatMessage(messages["“{name}” could not be read."], { name: item.file.name }),
          );
          return;
        }
      }
      setProgress(messages["Processing…"]);
      const bytes = await buildImagesPdf(prepared, {
        fit: settings.fit,
        margin: marginChoices[settings.margin],
        orientation: settings.orientation,
        pageSize: settings.pageSize,
      });
      const baseName = settings.fileName.trim().replace(/\.pdf$/i, "") || "images";
      downloadBlob(createPdfBlob(bytes), `${baseName}.pdf`);
    } catch {
      setError(messages["Something went wrong. Try again."]);
    } finally {
      setProgress("");
    }
  }

  if (items.length === 0) {
    return (
      <ToolFilePicker
        accept={acceptedImageTypes}
        icon={<PhotoIcon />}
        multiple
        labels={{
          choose: messages["Choose Images"],
          description:
            messages["Drop images here or choose them. JPEG, PNG, WebP, HEIC, GIF, and AVIF work."],
          drop: messages["Drop files to add them"],
          note: messages["Your files stay on this device."],
          title: messages["Choose images to combine"],
        }}
        onFiles={addFiles}
      />
    );
  }

  return (
    <div className="flex flex-col gap-6 pb-24">
      <IosListSection
        className="px-0"
        header={`${messages.Images} (${items.length})`}
        listClassName="overflow-visible"
      >
        {items.map(function renderItem(item, index) {
          return (
            <OrderedFileRow
              key={item.id}
              detail={formatBytes(item.file.size)}
              isDropTarget={dropIndex === index && draggedIndex !== index}
              isFirst={index === 0}
              isLast={index === items.length - 1}
              labels={{
                moveDown: messages["Move Down"],
                moveUp: messages["Move Up"],
                remove: messages.Remove,
              }}
              leading={
                <span className="size-11 overflow-hidden rounded-ios-sm bg-ios-fill">
                  {/* oxlint-disable-next-line nextjs/no-img-element -- Previews are local object URLs, which next/image cannot optimize. */}
                  <img
                    src={item.previewUrl}
                    alt=""
                    className="size-full object-cover"
                    onError={hideBrokenPreview}
                  />
                </span>
              }
              name={item.file.name}
              position={index + 1}
              onDragStart={function startDrag() {
                setDraggedIndex(index);
              }}
              onDragTarget={function markTarget() {
                setDropIndex(index);
              }}
              onDrop={function dropHere() {
                if (draggedIndex !== undefined) {
                  setItems(moveItem(items, draggedIndex, index));
                }
                setDraggedIndex(undefined);
                setDropIndex(undefined);
              }}
              onMove={function move(direction) {
                setItems(moveItem(items, index, index + direction));
              }}
              onRemove={function remove() {
                removeItem(item);
              }}
            />
          );
        })}
      </IosListSection>
      <div className="flex justify-end">
        <ToolFileButton
          accept={acceptedImageTypes}
          label={messages["Add More"]}
          multiple
          onFiles={addFiles}
        />
      </div>
      <ImagesToPdfOptions
        messages={messages}
        settings={settings}
        onChange={function updateSettings(changes) {
          setSettings({ ...settings, ...changes });
        }}
      />
      {error ? (
        <Text role="alert" className="px-5 text-ios-footnote text-ios-red">
          {error}
        </Text>
      ) : null}
      <IosFileDropZone label={messages["Drop files to add them"]} onFiles={addFiles} />
      <IosFloatingActionBar>
        <button
          type="button"
          disabled={progress !== ""}
          className={cn(iosFilledButtonClassName, "pointer-events-auto w-full max-w-sm")}
          onClick={function create() {
            void createPdf();
          }}
        >
          <span aria-live="polite">{progress || messages["Create PDF"]}</span>
        </button>
      </IosFloatingActionBar>
    </div>
  );
}
