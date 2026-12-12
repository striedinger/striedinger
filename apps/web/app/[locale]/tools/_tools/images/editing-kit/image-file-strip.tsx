"use client";
import type * as React from "react";

import type { ImageFileItem } from "./batch-export";

import { ToolFileButton } from "../../../../../../components/tools/tool-file-button";
import { maxBatchImages } from "./batch-export";
import { ImageFileThumbnail } from "./image-file-thumbnail";

interface ImageFileStripProps {
  readonly items: readonly ImageFileItem[];
  readonly labels: { readonly addMore: string; readonly clear: string; readonly remove: string };
  readonly onAdd: (files: readonly File[]) => void;
  readonly onClear: () => void;
  readonly onRemove: (id: string) => void;
  readonly onSelect: (id: string) => void;
  readonly selectedId: string | undefined;
}

export function ImageFileStrip({
  items,
  labels,
  onAdd,
  onClear,
  onRemove,
  onSelect,
  selectedId,
}: ImageFileStripProps): React.JSX.Element {
  return (
    <div className="flex flex-col gap-2">
      <ul className="m-0 flex list-none gap-3 overflow-x-auto px-1 pt-2 pb-1">
        {items.map(function renderThumbnail(item) {
          return (
            <ImageFileThumbnail
              key={item.id}
              file={item.file}
              isSelected={item.id === selectedId}
              removeLabel={labels.remove}
              onRemove={function removeItem() {
                onRemove(item.id);
              }}
              onSelect={function selectItem() {
                onSelect(item.id);
              }}
            />
          );
        })}
      </ul>
      <div className="flex items-center gap-2">
        {items.length < maxBatchImages ? (
          <ToolFileButton accept="image/*" multiple label={labels.addMore} onFiles={onAdd} />
        ) : null}
        <button
          type="button"
          className="flex h-8 items-center px-2 text-ios-subheadline text-ios-tint outline-none active:opacity-60"
          onClick={onClear}
        >
          {labels.clear}
        </button>
      </div>
    </div>
  );
}
