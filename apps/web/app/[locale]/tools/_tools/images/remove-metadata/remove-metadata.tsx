"use client";
import type * as React from "react";

import { LockIcon } from "@workspace/icons/lock-icon";
import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useRef, useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { RemoveMetadataMessageKey } from "./remove-metadata-messages";

import { iosFilledButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosFileDropZone } from "../../../../../../components/ios/ios-file-drop-zone";
import { IosFloatingActionBar } from "../../../../../../components/ios/ios-floating-action-bar";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { ToolFileButton } from "../../../../../../components/tools/tool-file-button";
import { ToolFilePicker } from "../../../../../../components/tools/tool-file-picker";
import { downloadBlob } from "../../../../../../lib/download-blob";
import { createZip } from "../../../../../../lib/tools/create-zip";
import { forEachWithConcurrency } from "../batch-shared/for-each-with-concurrency";
import {
  cleanImageFile,
  ImageTooLargeToRotateError,
  UnsupportedFormatError,
  type CleanImageOptions,
} from "./clean-image-file";
import { RemoveMetadataRow, type CleanItem } from "./remove-metadata-row";

interface RemoveMetadataProps {
  readonly messages: ToolMessages<RemoveMetadataMessageKey>;
}

const maxFiles = 100;
const acceptedTypes = "image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp";

export function RemoveMetadata({ messages }: RemoveMetadataProps): React.JSX.Element {
  const [items, setItems] = useState<CleanItem[]>([]);
  const [options, setOptions] = useState<CleanImageOptions>({
    keepColorProfile: true,
    keepOrientation: true,
    rotatePixels: false,
  });
  const [isZipping, setIsZipping] = useState(false);
  const [hasDownloadFailed, setHasDownloadFailed] = useState(false);
  const runRef = useRef(0);
  const finishedItems = items.filter(function isDone(item) {
    return item.status === "done";
  });

  function processItems(targets: readonly CleanItem[], nextOptions: CleanImageOptions) {
    const run = runRef.current;
    void forEachWithConcurrency(targets, 3, async function cleanTarget(target) {
      if (run !== runRef.current) return;
      try {
        const result = await cleanImageFile(target.file, nextOptions);
        updateItem(run, target.id, { status: "done", result });
      } catch (error) {
        updateItem(run, target.id, {
          status: "error",
          error: describeCleanError(error),
        });
      }
    });
  }

  function describeCleanError(error: unknown) {
    if (error instanceof UnsupportedFormatError) {
      return messages["This format is not supported. Use JPEG, PNG, or WebP."];
    }
    if (error instanceof ImageTooLargeToRotateError) {
      return messages[
        "This photo is too large for this browser to rotate. Turn off pixel rotation to clean it without re-encoding."
      ];
    }
    return messages["This file could not be read."];
  }

  function updateItem(run: number, id: string, update: Partial<CleanItem>) {
    if (run !== runRef.current) return;
    setItems(function applyUpdate<Item extends CleanItem>(current: readonly Readonly<Item>[]) {
      return current.map(function updateMatching(item) {
        return item.id === id ? { ...item, ...update } : item;
      });
    });
  }

  function addFiles(files: readonly File[]) {
    const added = files
      .slice(0, Math.max(0, maxFiles - items.length))
      .map(function createItem(file): CleanItem {
        return { file, id: crypto.randomUUID(), status: "pending" };
      });
    setItems(items.concat(added));
    processItems(added, options);
  }

  function changeOptions(update: Partial<CleanImageOptions>) {
    const nextOptions = { ...options, ...update };
    setOptions(nextOptions);
    runRef.current += 1;
    const pending = items.map(function resetItem(item): CleanItem {
      return { file: item.file, id: item.id, status: "pending" };
    });
    setItems(pending);
    processItems(pending, nextOptions);
  }

  async function downloadAll() {
    const [onlyItem] = finishedItems;
    if (finishedItems.length === 1 && onlyItem?.result) {
      downloadBlob(onlyItem.result.blob, onlyItem.file.name);
      return;
    }
    setIsZipping(true);
    setHasDownloadFailed(false);
    try {
      const zip = await createZip(
        finishedItems.flatMap(function createEntry(item) {
          return item.result ? [{ name: item.file.name, data: item.result.blob }] : [];
        }),
      );
      downloadBlob(zip, "without-metadata.zip");
    } catch {
      setHasDownloadFailed(true);
    } finally {
      setIsZipping(false);
    }
  }

  if (items.length === 0) {
    return (
      <ToolFilePicker
        accept={acceptedTypes}
        multiple
        icon={<LockIcon />}
        labels={{
          choose: messages["Choose Images"],
          description:
            messages[
              "Strip EXIF, GPS location, XMP, IPTC, and comments from JPEG, PNG, and WebP files without re-encoding them."
            ],
          drop: messages["Drop files to add them"],
          note: messages["Your files stay on this device."],
          title: messages["Remove photo metadata"],
        }}
        onFiles={addFiles}
      />
    );
  }

  return (
    <div className="flex flex-col gap-6 pb-24">
      <IosListSection
        className="px-0"
        header={messages.Options}
        footer={
          messages[
            "Keeping the color profile preserves accurate colors. Orientation alone keeps photos upright and reveals nothing about you. Rotating the pixels re-encodes the image and drops its color profile."
          ]
        }
      >
        <IosSwitchRow
          label={messages["Keep color profile"]}
          checked={options.keepColorProfile}
          onCheckedChange={function toggleProfile(keepColorProfile) {
            changeOptions({ keepColorProfile });
          }}
        />
        <IosSwitchRow
          label={messages["Keep orientation"]}
          checked={options.keepOrientation && !options.rotatePixels}
          disabled={options.rotatePixels}
          onCheckedChange={function toggleOrientation(keepOrientation) {
            changeOptions({ keepOrientation });
          }}
        />
        <IosSwitchRow
          label={messages["Rotate pixels instead (re-encodes)"]}
          checked={options.rotatePixels}
          onCheckedChange={function toggleRotation(rotatePixels) {
            changeOptions({ rotatePixels });
          }}
        />
      </IosListSection>
      <section className="flex flex-col" aria-label={messages.Results}>
        <div className="flex items-center justify-between gap-3 px-5 pb-1.5">
          <Text as="h2" className="text-ios-subheadline font-semibold text-ios-secondary-label">
            {messages.Results}
          </Text>
          <div className="flex gap-2">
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
                runRef.current += 1;
                setItems([]);
              }}
            >
              {messages.Clear}
            </button>
          </div>
        </div>
        <ul className="m-0 flex list-none flex-col overflow-hidden rounded-ios-xl bg-ios-grouped-cell p-0">
          {items.map(function renderItem(item) {
            return (
              <RemoveMetadataRow
                key={item.id}
                item={item}
                messages={messages}
                onRemove={function removeItem() {
                  setItems(
                    items.filter(function keepOthers(other) {
                      return other.id !== item.id;
                    }),
                  );
                }}
              />
            );
          })}
        </ul>
      </section>
      {hasDownloadFailed ? (
        <Text role="alert" className="px-5 text-ios-footnote text-ios-red">
          {messages["Something went wrong. Try again."]}
        </Text>
      ) : null}
      <IosFileDropZone label={messages["Drop files to add them"]} onFiles={addFiles} />
      <IosFloatingActionBar>
        <button
          type="button"
          disabled={finishedItems.length === 0 || isZipping}
          className={cn(iosFilledButtonClassName, "pointer-events-auto w-full max-w-sm")}
          onClick={function startDownload() {
            void downloadAll();
          }}
        >
          {isZipping
            ? messages["Processing…"]
            : finishedItems.length > 1
              ? messages["Download ZIP"]
              : messages.Download}
        </button>
      </IosFloatingActionBar>
    </div>
  );
}
