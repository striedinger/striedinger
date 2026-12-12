"use client";
import type * as React from "react";

import { FolderIcon } from "@workspace/icons/folder-icon";
import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { PickedTree } from "../shared/picked-file";
import type { FolderAnalyzerMessageKey } from "./folder-analyzer-messages";

import { iosFilledButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosFloatingActionBar } from "../../../../../../components/ios/ios-floating-action-bar";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { IosValueRow } from "../../../../../../components/ios/ios-value-row";
import { ToolFileButton } from "../../../../../../components/tools/tool-file-button";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { downloadBlob } from "../../../../../../lib/download-blob";
import { getNumberFormat } from "../../../../../../lib/intl-cache";
import { categoryLabelKeys } from "../shared/category-label-keys";
import { FolderDropZone } from "../shared/folder-drop-zone";
import { FolderPicker } from "../shared/folder-picker";
import { formatFileSize } from "../shared/format-file-size";
import { toPickedFiles } from "../shared/picked-file";
import { toCsv } from "../shared/to-csv";
import {
  analyzeFolder,
  findLargestFiles,
  summarizeByCategory,
  summarizeByExtension,
  type FolderNode,
} from "./analyze-folder";
import { categoryColorClassNames } from "./category-colors";
import { FolderTreemap } from "./folder-treemap";
import { SizeBarList } from "./size-bar-list";

interface FolderAnalyzerProps {
  readonly locale: string;
  readonly messages: ToolMessages<FolderAnalyzerMessageKey>;
}

export function FolderAnalyzer({ locale, messages }: FolderAnalyzerProps): React.JSX.Element {
  const [tree, setTree] = useState<PickedTree | null>(null);
  const [trail, setTrail] = useState<FolderNode[]>([]);
  const [breakdown, setBreakdown] = useState<"type" | "extension">("type");

  function pickTree<NextType extends PickedTree>(next: Readonly<NextType>) {
    setTree(next);
    setTrail([]);
  }

  if (!tree) {
    return (
      <FolderPicker
        primary="folder"
        icon={<FolderIcon />}
        labels={{
          chooseFiles: messages["Choose Files"],
          chooseFolder: messages["Choose Folder"],
          description: messages["See what takes up space and which kinds of files fill a folder."],
          drop: messages["Drop a folder to analyze it"],
          note: messages["Your files stay on this device."],
          title: messages["Analyze a Folder"],
        }}
        onPick={pickTree}
      />
    );
  }

  const analysis = analyzeFolder(tree.files, tree.emptyFolders);
  const { root } = analysis;
  const current = trail.at(-1) ?? root;
  const largestFiles = findLargestFiles(analysis.files, 25);
  const numberFormat = getNumberFormat(locale, {});
  const bars =
    breakdown === "type"
      ? summarizeByCategory(analysis.files).map(function toBar(
          summary: Readonly<ReturnType<typeof summarizeByCategory>[number]>,
        ) {
          return {
            key: summary.category,
            label: messages[categoryLabelKeys[summary.category]],
            detail: formatMessage(messages["{count} files"], {
              count: numberFormat.format(summary.count),
            }),
            size: summary.size,
            colorClassName: categoryColorClassNames[summary.category],
          };
        })
      : summarizeByExtension(analysis.files)
          .slice(0, 30)
          .map(function toBar(summary: Readonly<ReturnType<typeof summarizeByExtension>[number]>) {
            return {
              key: summary.extension,
              label: summary.extension ? `.${summary.extension}` : messages["No extension"],
              detail: formatMessage(messages["{count} files"], {
                count: numberFormat.format(summary.count),
              }),
              size: summary.size,
              colorClassName: categoryColorClassNames[summary.category],
            };
          });

  function sizeOf(size: number) {
    return formatFileSize(size, locale);
  }

  function exportCsv() {
    const rows = [
      [
        messages.Path,
        messages.Size,
        messages.Extension,
        messages.Category,
        messages["Last Modified"],
      ],
      ...analysis.files.map(function toRow(file) {
        return [
          file.path,
          file.size,
          file.extension,
          messages[categoryLabelKeys[file.category]],
          new Date(file.lastModified).toISOString(),
        ];
      }),
    ];
    downloadBlob(
      new Blob([`﻿${toCsv(rows)}`], { type: "text/csv;charset=utf-8" }),
      `${root.name || "folder"}-report.csv`,
    );
  }

  return (
    <div className="flex flex-col gap-6 pb-24">
      <FolderDropZone label={messages["Drop a folder to analyze it"]} onDrop={pickTree} />
      <div className="flex items-center justify-between gap-3 px-1">
        <Text
          as="p"
          numberOfLines={1}
          className="min-w-0 text-ios-body font-semibold text-ios-label"
        >
          {root.name || messages.Files}
        </Text>
        <ToolFileButton
          accept="*/*"
          directory
          label={messages["Choose Another"]}
          onFiles={function pickFolder(files) {
            pickTree({ emptyFolders: [], files: toPickedFiles(files) });
          }}
        />
      </div>
      <IosListSection className="px-0" header={messages.Summary}>
        <IosValueRow label={messages["Total Size"]} value={sizeOf(root.size)} />
        <IosValueRow label={messages.Files} value={numberFormat.format(root.fileCount)} />
        <IosValueRow label={messages.Folders} value={numberFormat.format(analysis.folderCount)} />
        <IosValueRow
          label={messages["Empty Folders"]}
          value={numberFormat.format(analysis.emptyFolders.length)}
        />
        {largestFiles[0] ? (
          <IosValueRow
            label={messages["Largest File"]}
            value={`${largestFiles[0].name} · ${sizeOf(largestFiles[0].size)}`}
          />
        ) : null}
      </IosListSection>
      <section aria-label={messages.Map} className="flex flex-col gap-2">
        <nav
          aria-label={messages.Map}
          className="flex flex-wrap items-center gap-1 px-4 text-ios-subheadline"
        >
          {[root, ...trail].map(function renderCrumb<
            NodeType extends FolderNode,
            Item extends FolderNode,
          >(node: Readonly<NodeType>, index: number, nodes: readonly Readonly<Item>[]) {
            const isCurrent = index === nodes.length - 1;
            return (
              <span key={node.path} className="flex items-center gap-1">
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
                    setTrail(trail.slice(0, index));
                  }}
                >
                  {node.name || messages.Files}
                </button>
              </span>
            );
          })}
        </nav>
        <FolderTreemap
          folder={current}
          locale={locale}
          messages={messages}
          onOpenFolder={function openFolder<FolderType extends FolderNode>(
            folder: Readonly<FolderType>,
          ) {
            setTrail([...trail, folder]);
          }}
        />
        <Text className="px-5 text-ios-footnote text-ios-secondary-label">
          {messages["Tap a folder to look inside."]}
        </Text>
      </section>
      <section aria-label={messages.Breakdown} className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-3 px-5">
          <Text as="h2" className="text-ios-subheadline font-semibold text-ios-secondary-label">
            {messages.Breakdown}
          </Text>
          <IosSegmentedControl
            className="w-56"
            label={messages.Breakdown}
            value={breakdown}
            options={[
              { value: "type", label: messages["By Type"] },
              { value: "extension", label: messages["By Extension"] },
            ]}
            onChange={setBreakdown}
          />
        </div>
        <SizeBarList bars={bars} formatSize={sizeOf} />
      </section>
      <IosListSection className="px-0" header={messages["Largest Files"]}>
        {largestFiles.map(function renderFile(file) {
          return <IosValueRow key={file.path} label={file.path} value={sizeOf(file.size)} />;
        })}
      </IosListSection>
      <IosListSection
        className="px-0"
        header={messages["Empty Folders"]}
        footer={
          messages["Empty folders are found when you drop a folder; folder pickers skip them."]
        }
      >
        {analysis.emptyFolders.slice(0, 200).map(function renderFolder(path) {
          return <IosValueRow key={path} label={`${path}/`} value="" />;
        })}
        {analysis.emptyFolders.length === 0 ? <IosValueRow label="—" value="" /> : null}
      </IosListSection>
      <IosFloatingActionBar>
        <button
          type="button"
          className={cn(iosFilledButtonClassName, "pointer-events-auto w-full max-w-sm")}
          onClick={exportCsv}
        >
          {messages["Export CSV"]}
        </button>
      </IosFloatingActionBar>
    </div>
  );
}
