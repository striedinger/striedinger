import type * as React from "react";

import { ChevronRightIcon } from "@workspace/icons/chevron-right-icon";
import { DocIcon } from "@workspace/icons/doc-icon";
import { FolderIcon } from "@workspace/icons/folder-icon";
import { LockIcon } from "@workspace/icons/lock-icon";
import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";

import { ToolSelectionCheckbox } from "../../../../../../components/tools/tool-selection-checkbox";
import { hasText } from "../../../../../../lib/values";

interface ZipListRowProps {
  readonly checked: boolean | "mixed";
  readonly detail: string;
  readonly kind: "folder" | "file";
  readonly locked?: boolean;
  readonly name: string;
  readonly onOpen: () => void;
  readonly onToggle: () => void;
  readonly openLabel: string;
  readonly selectable: boolean;
  readonly selectLabel: string;
  readonly warning?: string | undefined;
}

export function ZipListRow({
  checked,
  detail,
  kind,
  locked = false,
  name,
  onOpen,
  onToggle,
  openLabel,
  selectable,
  selectLabel,
  warning,
}: ZipListRowProps): React.JSX.Element {
  return (
    <li className="relative flex min-h-14 items-center pl-1 not-last:after:absolute not-last:after:right-0 not-last:after:bottom-0 not-last:after:left-24 not-last:after:h-px not-last:after:scale-y-50 not-last:after:bg-ios-separator">
      <ToolSelectionCheckbox
        checked={checked}
        disabled={!selectable}
        label={selectLabel}
        onToggle={onToggle}
      />
      <button
        type="button"
        aria-label={openLabel}
        className="flex min-w-0 flex-1 items-center gap-3 py-2 pr-4 text-left outline-none focus-visible:bg-ios-fill active:bg-ios-grouped-cell-pressed"
        onClick={onOpen}
      >
        <span
          aria-hidden="true"
          className={cn(
            "flex size-9 shrink-0 items-center justify-center rounded-ios-sm [&_svg]:size-5",
            kind === "folder"
              ? "bg-ios-blue/15 text-ios-blue"
              : "bg-ios-fill text-ios-secondary-label",
          )}
        >
          {kind === "folder" ? <FolderIcon /> : locked ? <LockIcon /> : <DocIcon />}
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <Text as="span" numberOfLines={1} className="text-ios-body text-ios-label">
            {name}
          </Text>
          <Text
            as="span"
            numberOfLines={1}
            className="text-ios-footnote text-ios-secondary-label tabular-nums"
          >
            {detail}
            {hasText(warning) ? <span className="text-ios-orange"> · {warning}</span> : null}
          </Text>
        </span>
        {kind === "folder" ? (
          <ChevronRightIcon
            aria-hidden="true"
            className="size-4 shrink-0 text-ios-tertiary-label"
            strokeWidth={2.6}
          />
        ) : null}
      </button>
    </li>
  );
}
