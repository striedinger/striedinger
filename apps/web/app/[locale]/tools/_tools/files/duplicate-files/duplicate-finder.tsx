"use client";
import type * as React from "react";

import { SquareStackFillIcon } from "@workspace/icons/square-stack-fill-icon";
import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useEffect, useRef, useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { PickedFile, PickedTree } from "../shared/picked-file";
import type { DuplicateFilesMessageKey } from "./duplicate-files-messages";
import type { DuplicateGroup } from "./find-duplicates";

import { iosFilledButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosFloatingActionBar } from "../../../../../../components/ios/ios-floating-action-bar";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { IosValueRow } from "../../../../../../components/ios/ios-value-row";
import { ToolCopyButton } from "../../../../../../components/tools/tool-copy-button";
import { ToolFileButton } from "../../../../../../components/tools/tool-file-button";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolSelectionCheckbox } from "../../../../../../components/tools/tool-selection-checkbox";
import { downloadBlob } from "../../../../../../lib/download-blob";
import { getDateTimeFormat, getNumberFormat } from "../../../../../../lib/intl-cache";
import { FolderDropZone } from "../shared/folder-drop-zone";
import { FolderPicker } from "../shared/folder-picker";
import { formatFileSize } from "../shared/format-file-size";
import { toPickedFiles } from "../shared/picked-file";
import { toCsv } from "../shared/to-csv";
import { findDuplicateGroups, hashBlob, wastedBytes } from "./find-duplicates";

interface DuplicateFinderProps {
  readonly locale: string;
  readonly messages: ToolMessages<DuplicateFilesMessageKey>;
}

type ScanState =
  | { readonly status: "scanning"; readonly progress: number }
  | { readonly status: "done"; readonly groups: readonly DuplicateGroup<PickedFile>[] }
  | { readonly status: "error" };

const groupLimit = 200;

export function DuplicateFinder({ locale, messages }: DuplicateFinderProps): React.JSX.Element {
  const [files, setFiles] = useState<PickedFile[]>([]);
  const [includeEmpty, setIncludeEmpty] = useState(false);
  const [scan, setScan] = useState<ScanState | null>(null);
  const [kept, setKept] = useState<ReadonlySet<string>>(new Set());
  const scanIdRef = useRef(0);

  useEffect(
    function scanFiles(): (() => void) | undefined {
      if (files.length === 0) return undefined;
      const scanId = scanIdRef.current + 1;
      scanIdRef.current = scanId;
      function isCancelled() {
        return scanIdRef.current !== scanId;
      }
      let reportedPercent = 0;
      async function run() {
        const { createXXHash64 } = await import("hash-wasm");
        const hasher = await createXXHash64();
        const groups = await findDuplicateGroups(files, {
          hash: function hashWithXxHash(blob) {
            return hashBlob(blob, hasher, isCancelled);
          },
          includeEmpty,
          isCancelled,
          onProgress: function reportProgress(done, total) {
            const percent = total === 0 ? 100 : Math.floor((done / total) * 100);
            if (isCancelled() || percent === reportedPercent) return;
            reportedPercent = percent;
            setScan({ status: "scanning", progress: percent / 100 });
          },
          toBlob: selectFile,
        });
        if (isCancelled()) return;
        setKept(
          new Set(
            groups.map(function mapSelectDefaultKeep(entryValue) {
              return selectDefaultKeep(entryValue);
            }),
          ),
        );
        setScan({ status: "done", groups });
      }
      queueMicrotask(function startScan() {
        if (!isCancelled()) setScan({ status: "scanning", progress: 0 });
      });
      run().catch(function reportFailure() {
        if (!isCancelled()) setScan({ status: "error" });
      });
      return function cancelScan() {
        scanIdRef.current += 1;
      };
    },
    [files, includeEmpty],
  );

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
        primary="folder"
        icon={<SquareStackFillIcon />}
        labels={{
          chooseFiles: messages["Choose Files"],
          chooseFolder: messages["Choose Folder"],
          description: messages["Add files or a folder to find files with identical content."],
          drop: messages["Drop files or folders to add them"],
          note: messages["Your files stay on this device."],
          title: messages["Find Duplicate Files"],
        }}
        onPick={addTree}
      />
    );
  }

  const groups = scan?.status === "done" ? scan.groups : [];
  const numberFormat = getNumberFormat(locale, {});
  const dateFormat = getDateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });
  const totalWasted = groups.reduce(function addWasted(sum, group) {
    return sum + wastedBytes(group);
  }, 0);
  const removablePaths = groups.flatMap(function listRemovable(group) {
    const hasKeeper = group.items.some(function isKept(item) {
      return kept.has(item.path);
    });
    return hasKeeper
      ? group.items
          .filter(function isRemoved(item) {
            return !kept.has(item.path);
          })
          .map(function selectPath(item) {
            return item.path;
          })
      : [];
  });

  function toggleKeep(path: string) {
    setKept(function updateKept(current) {
      const next = new Set(current);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  }

  function exportCsv() {
    const rows = [
      [messages.Group, messages.Path, messages.Size, messages.Hash, messages.Action],
      ...groups.flatMap(function toRows(group, index) {
        return group.items.map(function toRow(item) {
          return [
            index + 1,
            item.path,
            group.size,
            group.hash,
            kept.has(item.path) ? messages.Keep : messages.Remove,
          ];
        });
      }),
    ];
    downloadBlob(
      new Blob([`﻿${toCsv(rows)}`], { type: "text/csv;charset=utf-8" }),
      "duplicates-report.csv",
    );
  }

  return (
    <div className="flex flex-col gap-6 pb-24">
      <FolderDropZone label={messages["Drop files or folders to add them"]} onDrop={addTree} />
      <div className="flex flex-wrap items-center justify-end gap-2 px-1">
        <ToolFileButton
          accept="*/*"
          directory
          label={messages["Choose Another"]}
          onFiles={function replaceFiles(chosen) {
            setFiles(toPickedFiles(chosen));
          }}
        />
      </div>
      <IosListSection className="px-0" header={messages.Summary}>
        <IosValueRow label={messages["Files Scanned"]} value={numberFormat.format(files.length)} />
        <IosValueRow
          label={messages["Duplicate Groups"]}
          value={scan?.status === "done" ? numberFormat.format(groups.length) : "…"}
        />
        <IosValueRow
          label={messages["Wasted Space"]}
          value={scan?.status === "done" ? formatFileSize(totalWasted, locale) : "…"}
        />
        <IosSwitchRow
          label={messages["Include Empty Files"]}
          checked={includeEmpty}
          onCheckedChange={setIncludeEmpty}
        />
      </IosListSection>
      <Text
        as="p"
        aria-live="polite"
        aria-atomic="true"
        className={cn(
          "px-5 text-ios-footnote",
          scan?.status === "error" ? "text-ios-red" : "text-ios-secondary-label",
        )}
      >
        {scan?.status === "scanning"
          ? formatMessage(messages["Scanning… {percent}%"], {
              percent: Math.round(scan.progress * 100),
            })
          : scan?.status === "error"
            ? messages["Something went wrong. Try again."]
            : scan?.status === "done" && groups.length === 0
              ? messages["No duplicates found."]
              : scan?.status === "done"
                ? messages[
                    "Tap a copy to choose which to keep. Browsers can’t delete files, so use the report or the list to clean up."
                  ]
                : null}
      </Text>
      {groups.slice(0, groupLimit).map(function renderGroup(group) {
        return (
          <IosListSection
            key={group.hash + group.items[0]?.path}
            className="px-0"
            header={formatMessage(messages["{count} copies · {size} each"], {
              count: group.items.length,
              size: formatFileSize(group.size, locale),
            })}
          >
            {group.items.map(function renderItem(item) {
              const isKept = kept.has(item.path);
              return (
                <li
                  key={item.path}
                  className="relative flex min-h-14 items-center pr-4 pl-1 not-last:after:absolute not-last:after:right-0 not-last:after:bottom-0 not-last:after:left-12 not-last:after:h-px not-last:after:scale-y-50 not-last:after:bg-ios-separator"
                >
                  <ToolSelectionCheckbox
                    checked={isKept}
                    label={formatMessage(messages["Keep {name}"], { name: item.path })}
                    onToggle={function toggle() {
                      toggleKeep(item.path);
                    }}
                  />
                  <span className="flex min-w-0 flex-1 flex-col py-2">
                    <Text
                      as="span"
                      numberOfLines={2}
                      className="text-ios-body wrap-anywhere text-ios-label"
                    >
                      {item.path}
                    </Text>
                    <Text as="span" className="text-ios-footnote text-ios-secondary-label">
                      {dateFormat.format(item.file.lastModified)}
                    </Text>
                  </span>
                  <Text
                    as="span"
                    className={cn(
                      "shrink-0 text-ios-footnote font-semibold",
                      isKept ? "text-ios-green" : "text-ios-red",
                    )}
                  >
                    {isKept ? messages.Keep : messages.Remove}
                  </Text>
                </li>
              );
            })}
          </IosListSection>
        );
      })}
      {groups.length > 0 ? (
        <div className="flex justify-center">
          <ToolCopyButton
            label={messages["Copy Paths to Remove"]}
            copiedLabel={messages.Copied}
            value={removablePaths.join("\n")}
          />
        </div>
      ) : null}
      <IosFloatingActionBar>
        <button
          type="button"
          disabled={groups.length === 0}
          className={cn(iosFilledButtonClassName, "pointer-events-auto w-full max-w-sm")}
          onClick={exportCsv}
        >
          {messages["Export CSV"]}
        </button>
      </IosFloatingActionBar>
    </div>
  );
}

function selectDefaultKeep(group: DuplicateGroup<PickedFile>) {
  const oldest = group.items.reduce(function pickOldest(best, item) {
    return item.file.lastModified < best.file.lastModified ? item : best;
  });
  return oldest.path;
}

function selectFile(item: PickedFile) {
  return item.file;
}
