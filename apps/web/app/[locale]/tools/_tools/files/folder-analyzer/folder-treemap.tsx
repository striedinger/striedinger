import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { Fragment } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { AnalyzedFile, FolderNode } from "./analyze-folder";
import type { FolderAnalyzerMessageKey } from "./folder-analyzer-messages";

import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { formatFileSize } from "../shared/format-file-size";
import { categoryColorClassNames } from "./category-colors";
import { squarify } from "./squarify";

interface FolderTreemapProps {
  folder: FolderNode;
  locale: string;
  messages: ToolMessages<FolderAnalyzerMessageKey>;
  onOpenFolder: (folder: FolderNode) => void;
}

type TreemapEntry =
  | { kind: "folder"; folder: FolderNode }
  | { kind: "file"; file: AnalyzedFile }
  | { kind: "rest"; count: number; size: number };

const maxTiles = 80;
const width = 1000;
const height = 625;

/** A squarified treemap of a folder's direct contents; tap a folder's tile to open it. */
export function FolderTreemap({ folder, locale, messages, onOpenFolder }: FolderTreemapProps) {
  const entries: { data: TreemapEntry; value: number }[] = [
    ...folder.folders.map(function toFolderEntry(child) {
      return { data: { kind: "folder", folder: child } as const, value: child.size };
    }),
    ...folder.files.map(function toFileEntry(file) {
      return { data: { kind: "file", file } as const, value: file.size };
    }),
  ].toSorted(function byValueDescending(left, right) {
    return right.value - left.value;
  });
  const shown = entries.slice(0, maxTiles);
  const rest = entries.slice(maxTiles);
  const restSize = rest.reduce(function addSize(sum, entry) {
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
      {tiles.map(function renderTile(tile) {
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
              <div
                role="img"
                title={label}
                aria-label={label}
                className="absolute p-px"
                style={style}
              >
                {content}
              </div>
            )}
          </Fragment>
        );
      })}
    </div>
  );
}
