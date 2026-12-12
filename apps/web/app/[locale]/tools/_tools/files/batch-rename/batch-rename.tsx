"use client";
import type * as React from "react";

import { CloseIcon } from "@workspace/icons/close-icon";
import { PencilIcon } from "@workspace/icons/pencil-icon";
import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { PickedFile, PickedTree } from "../shared/picked-file";
import type { BatchRenameMessageKey } from "./batch-rename-messages";

import {
  iosChipButtonClassName,
  iosFilledButtonClassName,
} from "../../../../../../components/ios/ios-button-styles";
import { IosFloatingActionBar } from "../../../../../../components/ios/ios-floating-action-bar";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolFileButton } from "../../../../../../components/tools/tool-file-button";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { processBatch } from "../../../../../../lib/batch";
import { downloadBlob } from "../../../../../../lib/download-blob";
import { useDebouncedValue } from "../../../../../../lib/tools/use-debounced-value";
import { FolderDropZone } from "../shared/folder-drop-zone";
import { FolderPicker } from "../shared/folder-picker";
import { toPickedFiles } from "../shared/picked-file";
import { zipBlobs } from "../shared/zip-blobs";
import { defaultRenameOptions, planRenames, type RenameIssue } from "./rename-files";
import { RenameOptionsForm } from "./rename-options-form";

interface BatchRenameProps {
  readonly messages: ToolMessages<BatchRenameMessageKey>;
}

const rowLimit = 500;
const individualDownloadLimit = 20;

const issueLabelKeys = {
  duplicate: "Duplicate",
  empty: "Empty",
  invalid: "Invalid characters",
} as const satisfies Record<RenameIssue, BatchRenameMessageKey>;

export function BatchRename({ messages }: BatchRenameProps): React.JSX.Element {
  const [files, setFiles] = useState<PickedFile[]>([]);
  const [options, setOptions] = useState(defaultRenameOptions);
  const [progress, setProgress] = useState<number | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const debouncedOptions = useDebouncedValue(options, 150);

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
  }

  if (files.length === 0) {
    return (
      <FolderPicker
        icon={<PencilIcon />}
        labels={{
          chooseFiles: messages["Choose Files"],
          chooseFolder: messages["Choose Folder"],
          description:
            messages[
              "Build new names from patterns, preview them, and download the renamed files."
            ],
          drop: messages["Drop files to add them"],
          note: messages["Your files stay on this device."],
          title: messages["Rename Many Files"],
        }}
        onPick={addTree}
      />
    );
  }

  const plan = planRenames(
    files.map(function toSource({ file, path }) {
      const segments = path.split("/");
      return {
        lastModified: file.lastModified,
        name: file.name,
        parent: segments.length > 1 ? (segments.at(-2) ?? "") : "",
        size: file.size,
      };
    }),
    debouncedOptions,
  );
  const issueCount = plan.names.filter(function hasIssue(entry) {
    return entry.issue !== null;
  }).length;
  const canDownload = issueCount === 0 && !plan.regexError && progress === null;

  async function downloadZip() {
    setNotice(null);
    setProgress(0);
    try {
      const archive = await zipBlobs(
        files.map(function toSource(item, index) {
          return {
            data: item.file,
            lastModified: item.file.lastModified,
            path: plan.names[index]?.name ?? item.file.name,
          };
        }),
        {
          level: 0,
          onProgress: function reportProgress(done, total) {
            setProgress(total === 0 ? 1 : done / total);
          },
        },
      );
      downloadBlob(archive, "renamed-files.zip");
    } catch {
      setNotice(messages["Something went wrong. Try again."]);
    } finally {
      setProgress(null);
    }
  }

  async function downloadIndividually() {
    if (files.length > individualDownloadLimit) {
      setNotice(messages["Download up to 20 files at a time, or download them as a ZIP."]);
      return;
    }
    setNotice(null);
    for await (const [index, item] of processBatch(files.entries())) {
      downloadBlob(item.file, plan.names[index]?.name ?? item.file.name);

      await new Promise(function waitBetweenDownloads(resolve) {
        window.setTimeout(resolve, 250);
      });
    }
  }

  return (
    <div className="flex flex-col gap-6 pb-24">
      <FolderDropZone label={messages["Drop files to add them"]} onDrop={addTree} />
      <div className="grid items-start gap-6 lg:grid-cols-[22rem_minmax(0,1fr)]">
        <RenameOptionsForm
          messages={messages}
          options={options}
          regexError={plan.regexError}
          onChange={setOptions}
        />
        <div className="flex min-w-0 flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
            <Text
              as="h2"
              aria-live="polite"
              className="text-ios-subheadline font-semibold text-ios-secondary-label"
            >
              {formatMessage(messages["{count} files"], { count: files.length })}
              {issueCount > 0 ? (
                <span className="text-ios-red">
                  {" "}
                  · {formatMessage(messages["{count} names need attention"], { count: issueCount })}
                </span>
              ) : null}
            </Text>
            <span className="flex gap-2">
              <ToolFileButton
                accept="*/*"
                multiple
                label={messages["Add More"]}
                onFiles={function addFiles(chosen) {
                  addTree({ emptyFolders: [], files: toPickedFiles(chosen) });
                }}
              />
              <button
                type="button"
                className={iosChipButtonClassName}
                onClick={function clearFiles() {
                  setFiles([]);
                }}
              >
                {messages.Clear}
              </button>
            </span>
          </div>
          <IosListSection
            className="px-0"
            label={messages.Preview}
            footer={
              files.length > rowLimit
                ? formatMessage(messages["Showing the first {count} files."], { count: rowLimit })
                : null
            }
          >
            {files.slice(0, rowLimit).map(function renderRow(item, index) {
              const planned = plan.names[index];
              const issue = planned?.issue ?? null;
              return (
                <li
                  key={item.path}
                  className="relative flex min-h-14 items-center gap-2 py-2 pr-2 pl-4 not-last:after:absolute not-last:after:right-0 not-last:after:bottom-0 not-last:after:left-4 not-last:after:h-px not-last:after:scale-y-50 not-last:after:bg-ios-separator"
                >
                  <span className="flex min-w-0 flex-1 flex-col">
                    <Text
                      as="span"
                      numberOfLines={1}
                      title={item.path}
                      className="text-ios-footnote text-ios-secondary-label"
                    >
                      <span className="sr-only">{messages.Original}: </span>
                      {item.file.name}
                    </Text>
                    <Text
                      as="span"
                      numberOfLines={1}
                      className={cn("text-ios-body", issue ? "text-ios-red" : "text-ios-label")}
                    >
                      <span className="sr-only">{messages["New Name"]}: </span>
                      <span aria-hidden="true" className="text-ios-tertiary-label">
                        →{" "}
                      </span>
                      {planned?.name ?? ""}
                      {issue ? (
                        <span className="text-ios-footnote">
                          {" "}
                          · {messages[issueLabelKeys[issue]]}
                        </span>
                      ) : null}
                    </Text>
                  </span>
                  <button
                    type="button"
                    aria-label={`${messages.Remove} ${item.file.name}`}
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
          </IosListSection>
          {notice !== null || (!canDownload && progress === null) ? (
            <Text role="alert" className="px-5 text-ios-footnote text-ios-red">
              {notice ?? messages["Fix the highlighted names first."]}
            </Text>
          ) : null}
        </div>
      </div>
      <IosFloatingActionBar>
        <div className="pointer-events-auto flex w-full max-w-md items-center gap-2">
          <button
            type="button"
            disabled={!canDownload}
            className={cn(iosFilledButtonClassName, "flex-1")}
            onClick={function startZip() {
              void downloadZip();
            }}
          >
            <span aria-live="polite">
              {progress === null
                ? messages["Download ZIP"]
                : formatMessage(messages["Creating… {percent}%"], {
                    percent: Math.round(progress * 100),
                  })}
            </span>
          </button>
          <button
            type="button"
            disabled={!canDownload}
            className={cn(iosChipButtonClassName, "h-12.5 px-5 shadow-ios-button")}
            onClick={function startDownloads() {
              void downloadIndividually();
            }}
          >
            {messages["Download Files"]}
          </button>
        </div>
      </IosFloatingActionBar>
    </div>
  );
}
