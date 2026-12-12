"use client";
import type * as React from "react";
import type { MouseEvent, ReactNode } from "react";

import { CodeIcon } from "@workspace/icons/code-icon";
import { LinkIcon } from "@workspace/icons/link-icon";
import { ListBulletIcon } from "@workspace/icons/list-bullet-icon";
import { ListNumberIcon } from "@workspace/icons/list-number-icon";
import { QuoteIcon } from "@workspace/icons/quote-icon";
import { TableIcon } from "@workspace/icons/table-icon";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { ReadonlyValue } from "../../../../../../lib/values";
import type { MarkdownFormat } from "./markdown-editing";
import type { MarkdownEditorMessageKey } from "./markdown-editor-messages";

interface MarkdownToolbarProps {
  readonly messages: ToolMessages<MarkdownEditorMessageKey>;
  readonly onFormat: (format: MarkdownFormat) => void;
}

const toolbarItems: readonly {
  readonly format: MarkdownFormat;
  readonly icon: ReactNode;
  readonly label: MarkdownEditorMessageKey;
}[] = [
  { format: "bold", icon: <span className="font-bold">B</span>, label: "Bold" },
  { format: "italic", icon: <span className="font-serif italic">I</span>, label: "Italic" },
  { format: "heading", icon: <span className="font-bold">H</span>, label: "Heading" },
  { format: "link", icon: <LinkIcon aria-hidden="true" />, label: "Link" },
  { format: "bulletList", icon: <ListBulletIcon aria-hidden="true" />, label: "Bulleted list" },
  { format: "numberedList", icon: <ListNumberIcon aria-hidden="true" />, label: "Numbered list" },
  { format: "code", icon: <CodeIcon aria-hidden="true" />, label: "Code" },
  { format: "quote", icon: <QuoteIcon aria-hidden="true" />, label: "Quote" },
  { format: "table", icon: <TableIcon aria-hidden="true" />, label: "Table" },
];

function keepEditorSelection<EventType extends MouseEvent<HTMLButtonElement>>(
  event: Readonly<EventType>,
) {
  event.preventDefault();
}

export function MarkdownToolbar({ messages, onFormat }: MarkdownToolbarProps): React.JSX.Element {
  return (
    <div
      role="toolbar"
      aria-label={messages.Formatting}
      className="flex items-center gap-0.5 overflow-x-auto border-b border-ios-separator px-2 py-1"
    >
      {toolbarItems.map(function renderItem<ItemType extends (typeof toolbarItems)[number]>(
        item: ReadonlyValue<ItemType>,
      ) {
        return (
          <button
            key={item.format}
            type="button"
            title={messages[item.label]}
            aria-label={messages[item.label]}
            className="flex size-9 shrink-0 items-center justify-center rounded-ios-sm text-ios-body text-ios-tint outline-none focus-visible:bg-ios-fill active:bg-ios-fill [&_svg]:size-4.5"
            onMouseDown={keepEditorSelection}
            onClick={function applyFormat() {
              onFormat(item.format);
            }}
          >
            {item.icon}
          </button>
        );
      })}
    </div>
  );
}
