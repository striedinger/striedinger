import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { Fragment } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { ReadonlyValue } from "../../../../../../lib/values";
import type { AnalyzedFile, FolderNode } from "./analyze-folder";
import type { FolderAnalyzerMessageKey } from "./folder-analyzer-messages";

import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { formatFileSize } from "../shared/format-file-size";
import { categoryColorClassNames } from "./category-colors";
import { squarify } from "./squarify";

interface FolderTreemapProps {
  readonly folder: FolderNode;
  readonly locale: string;
  readonly messages: ToolMessages<FolderAnalyzerMessageKey>;
  readonly onOpenFolder: <FolderType extends FolderNode>(folder: Readonly<FolderType>) => void;
}

type TreemapEntry =
  | { readonly kind: "folder"; readonly folder: FolderNode }
  | { readonly kind: "file"; readonly file: AnalyzedFile }
  | { readonly kind: "rest"; readonly count: number; readonly size: number };

const maxTiles = 80;
const width = 1000;
const height = 625;

export function FolderTreemap<Props extends FolderTreemapProps>({
  folder,
  locale,
  messages,
  onOpenFolder,
}: Readonly<Props>): React.JSX.Element {
  const entries: { readonly data: TreemapEntry; readonly value: number }[] = [
    ...folder.folders.map(function toFolderEntry<ChildType extends FolderNode>(
      child: Readonly<ChildType>,
    ) {
      return { data: { kind: "folder", folder: child } as const, value: child.size };
    }),
    ...folder.files.map(function toFileEntry(file) {
      return { data: { kind: "file", file } as const, value: file.size };
    }),
  ].toSorted(function byValueDescending(
    left: { readonly value: number },
    right: { readonly value: number },
  ) {
    return right.value - left.value;
  });
  const shown = entries.slice(0, maxTiles);
  const rest = entries.slice(maxTiles);
  const restSize = rest.reduce(function addSize(sum, entry: { readonly value: number }) {
    return sum + entry.value;
  }, 0);
  const tiles = squarify(
    restSize > 0
      ? [
          ...shown,
          { data: { kind: "rest", count: rest.length, size: restSize } as const, value: restSize },
        ]
      : shown,
    { x: 0, y: 0, width, height },
  );

  return (
    <div className="relative aspect-16/10 w-full overflow-hidden rounded-ios-xl bg-ios-grouped-cell">
      {tiles.map(function renderTile<TileType extends (typeof tiles)[number]>(
        tile: ReadonlyValue<TileType>,
      ) {
        const style = {
          left: `${(tile.x / width) * 100}%`,
          top: `${(tile.y / height) * 100}%`,
          width: `${(tile.width / width) * 100}%`,
          height: `${(tile.height / height) * 100}%`,
        };
        const showsLabel = tile.width > 70 && tile.height > 36;
        const entry = tile.data;
        const name =
          entry.kind === "folder"
            ? entry.folder.name
            : entry.kind === "file"
              ? entry.file.name
              : formatMessage(messages["{count} more"], { count: entry.count });
        const size =
          entry.kind === "folder"
            ? entry.folder.size
            : entry.kind === "file"
              ? entry.file.size
              : entry.size;
        const label = `${name} · ${formatFileSize(size, locale)}`;
        const content = (
          <span
            key="content"
            className={cn(
              "flex size-full flex-col items-start justify-start overflow-hidden rounded-ios-xs p-1.5 text-left text-white",
              entry.kind === "folder"
                ? "bg-ios-tint/80"
                : entry.kind === "file"
                  ? categoryColorClassNames[entry.file.category]
                  : "bg-ios-gray/60",
            )}
          >
            {showsLabel ? (
              <>
                <Text
                  as="span"
                  numberOfLines={1}
                  className="max-w-full text-ios-caption1 font-semibold"
                >
                  {name}
                </Text>
                <Text as="span" className="text-ios-caption2 tabular-nums opacity-80">
                  {formatFileSize(size, locale)}
                </Text>
              </>
            ) : null}
          </span>
        );
        return (
          <Fragment
            key={
              entry.kind === "folder"
                ? `folder:${entry.folder.path}`
                : entry.kind === "file"
                  ? `file:${entry.file.path}`
                  : "rest"
            }
          >
            {entry.kind === "folder" ? (
              <button
                type="button"
                title={label}
                aria-label={formatMessage(messages["Open {name}"], { name: label })}
                className="absolute p-px outline-none focus-visible:z-10 focus-visible:ring-2 focus-visible:ring-ios-label active:opacity-70"
                style={style}
                onClick={function openFolder() {
                  onOpenFolder(entry.folder);
                }}
              >
                {content}
              </button>
            ) : (
              <figure title={label} aria-label={label} className="absolute p-px" style={style}>
                {content}
              </figure>
            )}
          </Fragment>
        );
      })}
    </div>
  );
}
