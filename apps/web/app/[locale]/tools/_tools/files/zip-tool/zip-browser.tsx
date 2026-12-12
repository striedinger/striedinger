"use client";
import type * as React from "react";

import { SquareStackFillIcon } from "@workspace/icons/square-stack-fill-icon";
import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { ZipEntry } from "./read-zip-directory";
import type { ZipToolMessageKey } from "./zip-tool-messages";

import {
  iosChipButtonClassName,
  iosFilledButtonClassName,
} from "../../../../../../components/ios/ios-button-styles";
import { IosFloatingActionBar } from "../../../../../../components/ios/ios-floating-action-bar";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolFileButton } from "../../../../../../components/tools/tool-file-button";
import { ToolFilePicker } from "../../../../../../components/tools/tool-file-picker";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { processBatch } from "../../../../../../lib/batch";
import { downloadBlob } from "../../../../../../lib/download-blob";
import { getDateTimeFormat } from "../../../../../../lib/intl-cache";
import { getBaseName } from "../../../../../../lib/tools/file-names";
import { hasText } from "../../../../../../lib/values";
import { formatFileSize } from "../shared/format-file-size";
import { zipBlobs } from "../shared/zip-blobs";
import { canExtract, extractZipEntry, readZipDirectory } from "./read-zip-directory";
import { ZipListRow } from "./zip-list-row";
import { ZipPreview } from "./zip-preview";
import { buildZipTree, getPathName, listFilesBelow } from "./zip-tree";

interface ZipBrowserProps {
  readonly locale: string;
  readonly messages: ToolMessages<ZipToolMessageKey>;
}

interface OpenArchive {
  readonly entries: readonly ZipEntry[];
  readonly file: File;
}

const rowLimit = 500;
const individualDownloadLimit = 20;

export function ZipBrowser({ locale, messages }: ZipBrowserProps): React.JSX.Element {
  const [archive, setArchive] = useState<OpenArchive | null>(null);
  const [failed, setFailed] = useState(false);
  const [folderPath, setFolderPath] = useState("");
  const [selectedPaths, setSelectedPaths] = useState<ReadonlySet<string>>(new Set());
  const [previewPath, setPreviewPath] = useState<string | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function openArchive(files: readonly File[]) {
    const [file] = files;
    if (!file) return;
    setFailed(false);
    setNotice(null);
    try {
      const entries = await readZipDirectory(file);
      setArchive({ entries, file });
      setFolderPath("");
      setSelectedPaths(new Set());
      setPreviewPath(null);
    } catch {
      setFailed(true);
    }
  }

  const picker = (
    <ToolFilePicker
      accept=".zip,application/zip,application/x-zip-compressed"
      icon={<SquareStackFillIcon />}
      labels={{
        choose: messages["Choose ZIP"],
        description: messages["Browse folders, preview files, and extract only what you need."],
        drop: messages["Drop a ZIP file to open it"],
        note: messages["Your files stay on this device."],
        title: messages["Open a ZIP Archive"],
      }}
      onFiles={function startOpening(files) {
        void openArchive(files);
      }}
    />
  );

  if (!archive) {
    return (
      <>
        {picker}
        {failed ? (
          <Text role="alert" className="px-5 text-ios-footnote text-ios-red">
            {messages["This is not a ZIP archive, or it is damaged."]}
          </Text>
        ) : null}
      </>
    );
  }

  const { entries, file } = archive;
  const tree = buildZipTree(entries);
  const folder = tree.get(folderPath) ?? tree.get("");
  const extractable = entries.filter(function filterCanExtract(entryValue) {
    return canExtract(entryValue);
  });
  const unsafeCount = entries.filter(function isUnsafe(entry) {
    return entry.unsafe;
  }).length;
  const hasEncrypted = entries.some(function isEncrypted(entry) {
    return entry.encrypted;
  });
  const rootFolder = tree.get("");
  const totalSize = rootFolder?.size ?? 0;
  const selectedEntries = extractable.filter(function isSelected(entry) {
    return selectedPaths.has(entry.path);
  });
  const previewEntry = entries.find(function isPreviewed(entry) {
    return entry.path === previewPath;
  });
  const dateFormat = getDateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });
  const breadcrumbs = folderPath
    .split("/")
    .filter(Boolean)
    .map(function createCrumb(segment, index, segments: readonly string[]) {
      return { name: segment, path: `${segments.slice(0, index + 1).join("/")}/` };
    });
  const folderRows = folder?.folders ?? [];
  const fileRows = folder?.files ?? [];
  const shownFolders = folderRows.slice(0, rowLimit);
  const shownFiles = fileRows.slice(0, Math.max(0, rowLimit - shownFolders.length));

  function toggleEntries(targets: readonly ZipEntry[]) {
    const paths = targets
      .filter(function filterCanExtract(entryValue) {
        return canExtract(entryValue);
      })
      .map(function selectPath(entry) {
        return entry.path;
      });
    setSelectedPaths(function updateSelection(current) {
      const next = new Set(current);
      const allSelected = paths.every(function isSelected(path) {
        return current.has(path);
      });
      for (const path of paths) {
        if (allSelected) next.delete(path);
        else next.add(path);
      }
      return next;
    });
  }

  function checkedState(targets: readonly ZipEntry[]): boolean | "mixed" {
    const candidates = targets.filter(function filterCanExtract(entryValue) {
      return canExtract(entryValue);
    });
    const count = candidates.filter(function isSelected(entry) {
      return selectedPaths.has(entry.path);
    }).length;
    if (count === 0) return false;
    return count === candidates.length ? true : "mixed";
  }

  async function downloadIndividually() {
    if (selectedEntries.length > individualDownloadLimit) {
      setNotice(messages["Download up to 20 files at a time, or download them as a ZIP."]);
      return;
    }
    setNotice(null);
    setProgress(0);
    try {
      for await (const [index, entry] of processBatch(selectedEntries.entries())) {
        downloadBlob(await extractZipEntry(file, entry), getPathName(entry.path));
        setProgress((index + 1) / selectedEntries.length);

        await new Promise(function waitBetweenDownloads(resolve) {
          window.setTimeout(resolve, 250);
        });
      }
    } catch {
      setNotice(messages["Something went wrong. Try again."]);
    } finally {
      setProgress(null);
    }
  }

  async function downloadAsZip() {
    setNotice(null);
    setProgress(0);
    try {
      const sources = [];
      const prefix = folderPath;
      for await (const [index, entry] of processBatch(selectedEntries.entries())) {
        sources.push({
          data: await extractZipEntry(file, entry),
          lastModified: entry.lastModified,
          path: entry.path.startsWith(prefix) ? entry.path.slice(prefix.length) : entry.path,
        });
        setProgress(((index + 1) / selectedEntries.length) * 0.5);
      }
      const zipped = await zipBlobs(sources, {
        level: 6,
        onProgress: function reportProgress(done, total) {
          setProgress(0.5 + (total === 0 ? 0.5 : (done / total) * 0.5));
        },
      });
      downloadBlob(zipped, `${getBaseName(file.name)}-selection.zip`);
    } catch {
      setNotice(messages["Something went wrong. Try again."]);
    } finally {
      setProgress(null);
    }
  }

  const footerNotes = [
    unsafeCount > 0
      ? formatMessage(
          messages["{count} entries with unsafe paths are hidden and never extracted."],
          { count: unsafeCount },
        )
      : null,
    hasEncrypted ? messages["Encrypted files can’t be extracted here."] : null,
    folderRows.length + fileRows.length > rowLimit
      ? formatMessage(messages["Showing the first {count} items."], { count: rowLimit })
      : null,
  ].filter(function isNote(note): note is string {
    return note !== null;
  });

  return (
    <div className="flex flex-col gap-6 pb-24">
      <div className="flex items-center justify-between gap-3 px-1">
        <span className="flex min-w-0 flex-col">
          <Text as="span" numberOfLines={1} className="text-ios-body font-semibold text-ios-label">
            {file.name}
          </Text>
          <Text as="span" className="text-ios-footnote text-ios-secondary-label tabular-nums">
            {formatMessage(messages["{count} files"], { count: rootFolder?.fileCount ?? 0 })} ·{" "}
            {formatMessage(messages["{size} uncompressed"], {
              size: formatFileSize(totalSize, locale),
            })}{" "}
            · {formatFileSize(file.size, locale)}
          </Text>
        </span>
        <ToolFileButton
          accept=".zip,application/zip"
          label={messages["Choose Another"]}
          onFiles={function startOpening(files) {
            void openArchive(files);
          }}
        />
      </div>
      {failed ? (
        <Text role="alert" className="px-5 text-ios-footnote text-ios-red">
          {messages["This is not a ZIP archive, or it is damaged."]}
        </Text>
      ) : null}
      {previewEntry ? (
        <ZipPreview
          key={previewEntry.path}
          archive={file}
          entry={previewEntry}
          messages={messages}
          onClose={function closePreview() {
            setPreviewPath(null);
          }}
        />
      ) : null}
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <nav
            aria-label={messages["All Files"]}
            className="flex min-w-0 flex-wrap items-center gap-1 text-ios-subheadline"
          >
            {[{ name: messages["All Files"], path: "" }, ...breadcrumbs].map(function renderCrumb(
              crumb: { readonly name: string; readonly path: string },
              index,
              crumbs: readonly { readonly name: string; readonly path: string }[],
            ) {
              const isCurrent = index === crumbs.length - 1;
              return (
                <span key={crumb.path} className="flex items-center gap-1">
                  {index > 0 ? (
                    <span aria-hidden="true" className="text-ios-tertiary-label">
                      /
                    </span>
                  ) : null}
                  <button
                    type="button"
                    aria-current={isCurrent ? "location" : undefined}
                    className={cn(
                      "rounded-ios-xs px-1 outline-none focus-visible:ring-2 focus-visible:ring-ios-tint/50",
                      isCurrent ? "font-semibold text-ios-label" : "text-ios-tint",
                    )}
                    onClick={function openCrumb() {
                      setFolderPath(crumb.path);
                    }}
                  >
                    {crumb.name}
                  </button>
                </span>
              );
            })}
          </nav>
          <button
            type="button"
            disabled={extractable.length === 0}
            className={iosChipButtonClassName}
            onClick={function toggleAll() {
              setSelectedPaths(
                selectedEntries.length === extractable.length
                  ? new Set()
                  : new Set(
                      extractable.map(function selectPath(entry) {
                        return entry.path;
                      }),
                    ),
              );
            }}
          >
            {selectedEntries.length === extractable.length && extractable.length > 0
              ? messages["Deselect All"]
              : messages["Select All"]}
          </button>
        </div>
        <IosListSection
          className="px-0"
          footer={footerNotes.length > 0 ? footerNotes.join(" ") : null}
        >
          {shownFolders.map(function renderFolder(path) {
            const child = tree.get(path);
            const name = getPathName(path);
            const below = listFilesBelow(tree, path);
            return (
              <ZipListRow
                key={path}
                kind="folder"
                name={name}
                detail={`${formatMessage(messages["{count} items"], { count: child?.fileCount ?? 0 })} · ${formatFileSize(child?.size ?? 0, locale)}`}
                checked={checkedState(below)}
                selectable={below.some(function someCanExtract(entryValue) {
                  return canExtract(entryValue);
                })}
                selectLabel={formatMessage(messages["Select {name}"], { name })}
                openLabel={formatMessage(messages["Open {name}"], { name })}
                onToggle={function toggleFolder() {
                  toggleEntries(below);
                }}
                onOpen={function openFolder() {
                  setFolderPath(path);
                }}
              />
            );
          })}
          {shownFiles.map(function renderFile(entry) {
            const name = getPathName(entry.path);
            const savings =
              entry.size > 0 ? Math.round((1 - entry.compressedSize / entry.size) * 100) : 0;
            const unsupported = !entry.encrypted && entry.method !== 0 && entry.method !== 8;
            return (
              <ZipListRow
                key={entry.path}
                kind="file"
                name={name}
                locked={entry.encrypted}
                detail={[
                  formatFileSize(entry.size, locale),
                  savings > 0
                    ? formatMessage(messages["{percent}% smaller"], { percent: savings })
                    : null,
                  dateFormat.format(entry.lastModified),
                ]
                  .filter(Boolean)
                  .join(" · ")}
                warning={
                  entry.encrypted
                    ? messages.Encrypted
                    : unsupported
                      ? messages["Unsupported compression"]
                      : undefined
                }
                checked={selectedPaths.has(entry.path)}
                selectable={canExtract(entry)}
                selectLabel={formatMessage(messages["Select {name}"], { name })}
                openLabel={formatMessage(messages["Open {name}"], { name })}
                onToggle={function toggleFile() {
                  toggleEntries([entry]);
                }}
                onOpen={function openFile() {
                  if (canExtract(entry)) setPreviewPath(entry.path);
                }}
              />
            );
          })}
        </IosListSection>
      </div>
      {hasText(notice) ? (
        <Text role="alert" className="px-5 text-ios-footnote text-ios-red">
          {notice}
        </Text>
      ) : null}
      {selectedEntries.length > 0 ? (
        <IosFloatingActionBar>
          <div className="pointer-events-auto flex w-full max-w-md items-center gap-2">
            <button
              type="button"
              disabled={progress !== null}
              className={cn(iosFilledButtonClassName, "flex-1")}
              onClick={function startZip() {
                void downloadAsZip();
              }}
            >
              <span aria-live="polite">
                {progress === null
                  ? `${messages["Download as ZIP"]} (${selectedEntries.length})`
                  : formatMessage(messages["Extracting… {percent}%"], {
                      percent: Math.round(progress * 100),
                    })}
              </span>
            </button>
            <button
              type="button"
              disabled={progress !== null}
              className={cn(iosChipButtonClassName, "h-12.5 px-5 shadow-ios-button")}
              onClick={function startDownloads() {
                void downloadIndividually();
              }}
            >
              {messages["Download Files"]}
            </button>
          </div>
        </IosFloatingActionBar>
      ) : null}
    </div>
  );
}
