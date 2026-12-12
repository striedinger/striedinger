"use client";
import type * as React from "react";

import { CloseIcon } from "@workspace/icons/close-icon";
import { SquareStackFillIcon } from "@workspace/icons/square-stack-fill-icon";
import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { PickedFile, PickedTree } from "../shared/picked-file";
import type { ZipToolMessageKey } from "./zip-tool-messages";

import {
  iosChipButtonClassName,
  iosFilledButtonClassName,
} from "../../../../../../components/ios/ios-button-styles";
import { IosFloatingActionBar } from "../../../../../../components/ios/ios-floating-action-bar";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolFileButton } from "../../../../../../components/tools/tool-file-button";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { downloadBlob } from "../../../../../../lib/download-blob";
import { sanitizeArchivePath } from "../shared/archive-paths";
import { FolderDropZone } from "../shared/folder-drop-zone";
import { FolderPicker } from "../shared/folder-picker";
import { formatFileSize } from "../shared/format-file-size";
import { toPickedFiles } from "../shared/picked-file";
import { zipBlobs } from "../shared/zip-blobs";

interface ZipCreatorProps {
  readonly locale: string;
  readonly messages: ToolMessages<ZipToolMessageKey>;
}

const rowLimit = 300;

export function ZipCreator({ locale, messages }: ZipCreatorProps): React.JSX.Element {
  const [files, setFiles] = useState<PickedFile[]>([]);
  const [emptyFolders, setEmptyFolders] = useState<string[]>([]);
  const [archiveName, setArchiveName] = useState("archive");
  const [level, setLevel] = useState(6);
  const [progress, setProgress] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);

  function addTree<TreeType extends PickedTree>(tree: Readonly<TreeType>) {
    setFiles(function appendFiles<Item extends PickedFile>(current: readonly Readonly<Item>[]) {
      const known = new Set(
        current.map(function selectPath(item) {
          return item.path;
        }),
      );
      return [
        ...current,
        ...tree.files.filter(function isNew(item) {
          return !known.has(item.path);
        }),
      ];
    });
    setEmptyFolders(function appendFolders(current: readonly string[]) {
      return [...new Set([...current, ...tree.emptyFolders])];
    });
  }

  function addFiles(chosen: readonly File[]) {
    addTree({ emptyFolders: [], files: toPickedFiles(chosen) });
  }

  async function createArchive() {
    setFailed(false);
    setProgress(0);
    try {
      const archive = await zipBlobs(
        [
          ...files.map(function toSource(item) {
            return { data: item.file, lastModified: item.file.lastModified, path: item.path };
          }),
          ...emptyFolders.map(function toFolderSource(path) {
            return { data: new Blob(), path: `${path}/` };
          }),
        ],
        {
          level,
          onProgress: function reportProgress(done, total) {
            setProgress(total === 0 ? 1 : done / total);
          },
        },
      );
      const name = sanitizeArchivePath(archiveName).replaceAll("/", "-") || "archive";
      downloadBlob(archive, name.toLowerCase().endsWith(".zip") ? name : `${name}.zip`);
    } catch {
      setFailed(true);
    } finally {
      setProgress(null);
    }
  }

  if (files.length === 0 && emptyFolders.length === 0) {
    return (
      <FolderPicker
        icon={<SquareStackFillIcon />}
        labels={{
          chooseFiles: messages["Add Files"],
          chooseFolder: messages["Choose Folder"],
          description: messages["Add files and folders. Their paths are kept inside the archive."],
          drop: messages["Drop files or folders to add them"],
          note: messages["Your files stay on this device."],
          title: messages["Bundle Files into a ZIP"],
        }}
        onPick={addTree}
      />
    );
  }

  const totalSize = files.reduce(function addSize(sum, item) {
    return sum + item.file.size;
  }, 0);

  return (
    <div className="flex flex-col gap-6 pb-24">
      <FolderDropZone label={messages["Drop files or folders to add them"]} onDrop={addTree} />
      <IosListSection
        className="px-0"
        header={formatMessage(messages["{count} files · {size}"], {
          count: files.length,
          size: formatFileSize(totalSize, locale),
        })}
        footer={
          files.length > rowLimit
            ? formatMessage(messages["Showing the first {count} items."], { count: rowLimit })
            : null
        }
      >
        {files.slice(0, rowLimit).map(function renderFile(item) {
          return (
            <li
              key={item.path}
              className="relative flex min-h-11 items-center gap-3 py-1.5 pr-2 pl-4 not-last:after:absolute not-last:after:right-0 not-last:after:bottom-0 not-last:after:left-4 not-last:after:h-px not-last:after:scale-y-50 not-last:after:bg-ios-separator"
            >
              <Text
                as="span"
                numberOfLines={1}
                title={item.path}
                className="min-w-0 flex-1 text-ios-body text-ios-label"
              >
                {item.path}
              </Text>
              <Text
                as="span"
                className="shrink-0 text-ios-footnote text-ios-secondary-label tabular-nums"
              >
                {formatFileSize(item.file.size, locale)}
              </Text>
              <button
                type="button"
                aria-label={`${messages.Remove} ${item.path}`}
                className="flex size-9 shrink-0 items-center justify-center rounded-full text-ios-secondary-label outline-none focus-visible:ring-2 focus-visible:ring-ios-tint/50 active:opacity-60 [&_svg]:size-4"
                onClick={function removeFile() {
                  setFiles(function withoutFile<Item extends PickedFile>(
                    current: readonly Readonly<Item>[],
                  ) {
                    return current.filter(function keep(candidate) {
                      return candidate.path !== item.path;
                    });
                  });
                }}
              >
                <CloseIcon strokeWidth={2.6} />
              </button>
            </li>
          );
        })}
        {emptyFolders.slice(0, 50).map(function renderFolder(path) {
          return (
            <li key={`${path}/`} className="flex min-h-11 items-center px-4">
              <Text as="span" numberOfLines={1} className="text-ios-body text-ios-secondary-label">
                {path}/
              </Text>
            </li>
          );
        })}
      </IosListSection>
      <div className="flex flex-wrap gap-2 px-1">
        <ToolFileButton accept="*/*" multiple label={messages["Add Files"]} onFiles={addFiles} />
        <ToolFileButton accept="*/*" directory label={messages["Add Folder"]} onFiles={addFiles} />
        <button
          type="button"
          className={iosChipButtonClassName}
          onClick={function clearAll() {
            setFiles([]);
            setEmptyFolders([]);
          }}
        >
          {messages.Clear}
        </button>
      </div>
      <IosListSection className="px-0" header={messages.Options}>
        <ToolTextInputRow
          label={messages["Archive Name"]}
          value={archiveName}
          onChange={setArchiveName}
        />
        <ToolSliderRow
          label={messages.Compression}
          min={0}
          max={9}
          value={level}
          formatValue={function formatLevel(value) {
            return value === 0
              ? messages.Store
              : formatMessage(messages["Level {level}"], { level: value });
          }}
          onChange={setLevel}
        />
      </IosListSection>
      {failed ? (
        <Text role="alert" className="px-5 text-ios-footnote text-ios-red">
          {messages["Something went wrong. Try again."]}
        </Text>
      ) : null}
      <IosFloatingActionBar>
        <button
          type="button"
          disabled={progress !== null}
          className={cn(iosFilledButtonClassName, "pointer-events-auto w-full max-w-sm")}
          onClick={function startCreating() {
            void createArchive();
          }}
        >
          <span aria-live="polite">
            {progress === null
              ? messages["Create ZIP"]
              : formatMessage(messages["Creating… {percent}%"], {
                  percent: Math.round(progress * 100),
                })}
          </span>
        </button>
      </IosFloatingActionBar>
    </div>
  );
}
