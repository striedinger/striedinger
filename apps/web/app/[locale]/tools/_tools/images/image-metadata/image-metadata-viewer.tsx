"use client";
import type * as React from "react";

import { PhotoIcon } from "@workspace/icons/photo-icon";
import { useRef, useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { ImageMetadataMessageKey } from "./image-metadata-messages";

import { IosFileDropZone } from "../../../../../../components/ios/ios-file-drop-zone";
import { ToolCopyButton } from "../../../../../../components/tools/tool-copy-button";
import { ToolFileButton } from "../../../../../../components/tools/tool-file-button";
import { ToolFilePicker } from "../../../../../../components/tools/tool-file-picker";
import { forEachWithConcurrency } from "../batch-shared/for-each-with-concurrency";
import { ImageMetadataCard, type MetadataItem } from "./image-metadata-card";
import { createMetadataJson } from "./metadata-json";
import { readImageMetadata } from "./read-image-metadata";

interface ImageMetadataViewerProps {
  readonly locale: string;
  readonly messages: ToolMessages<ImageMetadataMessageKey>;
}

const maxFiles = 50;
const acceptedTypes = "image/*,.heic,.heif,.avif,.tif,.tiff";

export function ImageMetadataViewer({
  locale,
  messages,
}: ImageMetadataViewerProps): React.JSX.Element {
  const [items, setItems] = useState<MetadataItem[]>([]);
  const generationRef = useRef(0);
  const allJson =
    items.length > 1
      ? JSON.stringify(
          items.flatMap(function selectJson<ItemType extends MetadataItem>(
            item: Readonly<ItemType>,
          ) {
            return item.metadata ? [createMetadataJson(item.file, item.metadata)] : [];
          }),
          null,
          2,
        )
      : "";

  function addFiles(files: readonly File[]) {
    const generation = generationRef.current;
    const added = files
      .slice(0, Math.max(0, maxFiles - items.length))
      .map(function createItem(file): MetadataItem {
        return { file, id: crypto.randomUUID() };
      });
    setItems(items.concat(added));
    void forEachWithConcurrency(added, 3, async function readItem<
      ItemType extends MetadataItem,
    >(item: Readonly<ItemType>) {
      if (generation !== generationRef.current) return;
      try {
        const metadata = await readImageMetadata(item.file);
        if (generation === generationRef.current) updateItem(item.id, { metadata });
      } catch {
        if (generation === generationRef.current) updateItem(item.id, { failed: true });
      }
    });
  }

  function updateItem<UpdateType extends Partial<MetadataItem>>(
    id: string,
    update: Readonly<UpdateType>,
  ) {
    setItems(function applyUpdate<Item extends MetadataItem>(current: readonly Readonly<Item>[]) {
      return current.map(function updateMatching<ItemType extends MetadataItem>(
        item: Readonly<ItemType>,
      ) {
        return item.id === id ? { ...item, ...update } : item;
      });
    });
  }

  if (items.length === 0) {
    return (
      <ToolFilePicker
        accept={acceptedTypes}
        multiple
        icon={<PhotoIcon />}
        labels={{
          choose: messages["Choose Images"],
          description:
            messages[
              "See dimensions, camera settings, location, and every EXIF, XMP, IPTC, and ICC tag of JPEG, PNG, HEIC, AVIF, WebP, TIFF, and GIF files."
            ],
          drop: messages["Drop files to add them"],
          note: messages["Your files stay on this device."],
          title: messages["Inspect image metadata"],
        }}
        onFiles={addFiles}
      />
    );
  }

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-wrap items-center justify-end gap-2 px-1">
        {allJson ? (
          <ToolCopyButton
            label={messages["Copy All as JSON"]}
            copiedLabel={messages.Copied}
            value={allJson}
          />
        ) : null}
        <ToolFileButton
          accept={acceptedTypes}
          multiple
          label={messages["Add More"]}
          onFiles={addFiles}
        />
        <button
          type="button"
          className="flex h-8 items-center rounded-full bg-ios-fill px-3.5 text-ios-subheadline font-semibold text-ios-red outline-none select-none focus-visible:ring-2 focus-visible:ring-ios-tint/50 active:opacity-60"
          onClick={function clearItems() {
            generationRef.current += 1;
            setItems([]);
          }}
        >
          {messages.Clear}
        </button>
      </div>
      {items.map(function renderItem<ItemType extends MetadataItem>(item: Readonly<ItemType>) {
        return (
          <ImageMetadataCard
            key={item.id}
            item={item}
            locale={locale}
            messages={messages}
            onRemove={function removeItem() {
              setItems(
                items.filter(function keepOthers<OtherType extends MetadataItem>(
                  other: Readonly<OtherType>,
                ) {
                  return other.id !== item.id;
                }),
              );
            }}
          />
        );
      })}
      <IosFileDropZone label={messages["Drop files to add them"]} onFiles={addFiles} />
    </div>
  );
}
