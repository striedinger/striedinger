"use client";
import type * as React from "react";
import type { ReactNode, RefObject } from "react";

import { CloseIcon } from "@workspace/icons/close-icon";
import { IndentDecreaseIcon } from "@workspace/icons/indent-decrease-icon";
import { IndentIncreaseIcon } from "@workspace/icons/indent-increase-icon";
import { ListBulletIcon } from "@workspace/icons/list-bullet-icon";
import { ListDashIcon } from "@workspace/icons/list-dash-icon";
import { ListNumberIcon } from "@workspace/icons/list-number-icon";
import { QuoteIcon } from "@workspace/icons/quote-icon";
import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useEffect, useState } from "react";

import type { ReadonlyValue } from "../../../lib/values";
import type { NotesMessages } from "./types";

import { iosStrongGlassClassName } from "../../../components/ios/ios-glass";
import {
  applyBlockStyle,
  changeIndent,
  emptyFormatState,
  readFormatState,
  toggleBlockQuote,
  toggleInlineStyle,
  toggleList,
  type NoteBlockStyle,
  type NoteFormatState,
  type NoteInlineStyle,
  type NoteListStyle,
} from "./note-commands";
import { NoteFormatIconButton } from "./note-format-icon-button";

interface NoteFormatPanelProps {
  readonly editorRef: RefObject<HTMLDivElement | null>;
  readonly focusEditor: () => HTMLDivElement | null;
  readonly messages: NotesMessages;
  readonly onClose: () => void;
}

export function NoteFormatPanel<Props extends NoteFormatPanelProps>({
  editorRef,
  focusEditor,
  messages,
  onClose,
}: Readonly<Props>): React.JSX.Element {
  const [formatState, setFormatState] = useState<NoteFormatState>(emptyFormatState);
  const blockStyles: ReadonlyArray<{
    readonly className: string;
    readonly label: string;
    readonly style: NoteBlockStyle;
  }> = [
    { style: "h1", label: messages.Title, className: "text-ios-title2 font-bold" },
    { style: "h2", label: messages.Heading, className: "text-[18px] font-bold" },
    { style: "h3", label: messages.Subheading, className: "text-ios-callout font-semibold" },
    { style: "p", label: messages.Body, className: "text-ios-subheadline" },
    { style: "pre", label: messages.Monostyled, className: "font-mono text-[14px]" },
  ];
  const inlineStyles: ReadonlyArray<{
    readonly className: string;
    readonly label: string;
    readonly style: NoteInlineStyle;
  }> = [
    { style: "bold", label: messages.Bold, className: "font-bold" },
    { style: "italic", label: messages.Italic, className: "italic font-serif" },
    { style: "underline", label: messages.Underline, className: "underline underline-offset-2" },
    { style: "strikeThrough", label: messages.Strikethrough, className: "line-through" },
  ];
  const listStyles: ReadonlyArray<{
    readonly icon: ReactNode;
    readonly label: string;
    readonly style: NoteListStyle;
  }> = [
    { style: "bulleted", label: messages["Bulleted List"], icon: <ListBulletIcon /> },
    { style: "dashed", label: messages["Dashed List"], icon: <ListDashIcon /> },
    { style: "numbered", label: messages["Numbered List"], icon: <ListNumberIcon /> },
  ];

  useEffect(
    function trackSelectionFormat() {
      let frame = 0;
      function updateFormatState() {
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(function readSelectionFormat() {
          const editor = editorRef.current;
          if (editor) setFormatState(readFormatState(editor));
        });
      }
      document.addEventListener("selectionchange", updateFormatState);
      updateFormatState();
      return function stopTrackingSelectionFormat() {
        cancelAnimationFrame(frame);
        document.removeEventListener("selectionchange", updateFormatState);
      };
    },
    [editorRef],
  );

  function runFormatCommand(
    command: <InputEditor extends HTMLDivElement>(editor: Readonly<InputEditor>) => void,
  ) {
    const editor = focusEditor();
    if (!editor) return;
    command(editor);
    setFormatState(readFormatState(editor));
  }

  return (
    <section
      aria-label={messages.Format}
      className={cn(
        "mx-2 mb-safe-keyboard-min-2 flex flex-col gap-3 rounded-ios-2xl px-5 pt-4 pb-5 md:m-0 md:mt-2",
        iosStrongGlassClassName,
      )}
    >
      <div className="flex items-center justify-between">
        <Text as="h2" className="text-ios-title3 font-bold text-ios-label">
          {messages.Format}
        </Text>
        <button
          type="button"
          aria-label={messages["Close Format"]}
          className="flex size-7.5 items-center justify-center rounded-full bg-ios-fill text-ios-secondary-label outline-none focus-visible:ring-2 focus-visible:ring-ios-tint"
          onClick={onClose}
        >
          <CloseIcon className="size-3.5" strokeWidth={3} />
        </button>
      </div>
      <div className="-mx-4 flex snap-x scrollbar-none gap-1 overflow-x-auto px-4">
        {blockStyles.map(function renderBlockStyle(blockStyle) {
          const isActive = formatState.blockStyle === blockStyle.style;
          return (
            <button
              key={blockStyle.style}
              type="button"
              aria-pressed={isActive}
              className={cn(
                "h-9 shrink-0 snap-start rounded-full px-3.5 whitespace-nowrap text-ios-label outline-none focus-visible:ring-2 focus-visible:ring-ios-tint aria-pressed:bg-ios-tint aria-pressed:text-black",
                blockStyle.className,
              )}
              onClick={function selectBlockStyle() {
                runFormatCommand(function applySelectedBlockStyle<
                  EditorType extends HTMLDivElement,
                >(editor: Readonly<EditorType>) {
                  applyBlockStyle(editor, blockStyle.style);
                });
              }}
            >
              {blockStyle.label}
            </button>
          );
        })}
      </div>
      <div className="grid grid-cols-4 overflow-hidden rounded-ios-lg bg-ios-fill/60">
        {inlineStyles.map(function renderInlineStyle(inlineStyle) {
          const isActive = formatState[inlineStyle.style];
          return (
            <button
              key={inlineStyle.style}
              type="button"
              aria-label={inlineStyle.label}
              aria-pressed={isActive}
              className="h-11 text-[19px] text-ios-label outline-none not-last:border-r-[0.5px] not-last:border-ios-separator focus-visible:bg-ios-fill aria-pressed:bg-ios-tint aria-pressed:text-black"
              onClick={function toggleSelectedInlineStyle() {
                runFormatCommand(function applyInlineStyle() {
                  toggleInlineStyle(inlineStyle.style);
                });
              }}
            >
              <span aria-hidden="true" className={inlineStyle.className}>
                {inlineStyle.label.charAt(0).toLocaleUpperCase()}
              </span>
            </button>
          );
        })}
      </div>
      <div className="flex gap-2">
        <div className="grid flex-3 grid-cols-3 overflow-hidden rounded-ios-lg bg-ios-fill/60">
          {listStyles.map(function renderListStyle<
            ListStyleType extends (typeof listStyles)[number],
          >(listStyle: ReadonlyValue<ListStyleType>) {
            return (
              <NoteFormatIconButton
                key={listStyle.style}
                label={listStyle.label}
                pressed={formatState.listStyle === listStyle.style}
                onClick={function toggleSelectedList() {
                  runFormatCommand(function applyListStyle<EditorType extends HTMLDivElement>(
                    editor: Readonly<EditorType>,
                  ) {
                    toggleList(editor, listStyle.style);
                  });
                }}
              >
                {listStyle.icon}
              </NoteFormatIconButton>
            );
          })}
        </div>
        <div className="grid flex-2 grid-cols-2 overflow-hidden rounded-ios-lg bg-ios-fill/60">
          <NoteFormatIconButton
            label={messages["Decrease Indent"]}
            disabled={!formatState.inList}
            onClick={function decreaseIndent() {
              runFormatCommand(function applyDecreaseIndent<EditorType extends HTMLDivElement>(
                editor: Readonly<EditorType>,
              ) {
                changeIndent(editor, "decrease");
              });
            }}
          >
            <IndentDecreaseIcon />
          </NoteFormatIconButton>
          <NoteFormatIconButton
            label={messages["Increase Indent"]}
            disabled={!formatState.inList}
            onClick={function increaseIndent() {
              runFormatCommand(function applyIncreaseIndent<EditorType extends HTMLDivElement>(
                editor: Readonly<EditorType>,
              ) {
                changeIndent(editor, "increase");
              });
            }}
          >
            <IndentIncreaseIcon />
          </NoteFormatIconButton>
        </div>
        <div className="grid flex-1 overflow-hidden rounded-ios-lg bg-ios-fill/60">
          <NoteFormatIconButton
            label={messages["Block Quote"]}
            pressed={formatState.blockQuote}
            onClick={function toggleQuote() {
              runFormatCommand(toggleBlockQuote);
            }}
          >
            <QuoteIcon />
          </NoteFormatIconButton>
        </div>
      </div>
    </section>
  );
}
