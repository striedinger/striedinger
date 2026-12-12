"use client";
import type * as React from "react";
import type { ClipboardEvent, DragEvent, PointerEvent, RefObject } from "react";

import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useEffectEvent, useLayoutEffect, useRef, useState } from "react";

import {
  changeIndent,
  insertImage,
  insertPlainText,
  ensureTitleLine,
  insertSanitizedHtml,
  normalizeChecklistItem,
  placeCaretAtEnd,
  prepareEditingCommands,
} from "./note-commands";
import { noteContentClassName } from "./note-content-styles";
import { isSafeNoteImageSource, sanitizeNoteHtml } from "./note-html";
import { prepareNoteImageOrSkip } from "./note-image";

interface NoteEditorProps {
  readonly editorRef: RefObject<HTMLDivElement | null>;
  readonly html: string;
  readonly label: string;
  readonly noteId: string;
  readonly onEditingChange: (isEditing: boolean, timeStamp: number) => void;
  readonly onHtmlChange: (noteId: string, html: string) => void;
  readonly focusOnOpen: boolean;
  readonly onReadOnlyInteraction: () => void;
  readonly readOnly: boolean;
}

const saveDelayMilliseconds = 280;
const checklistHitWidth = 34;

export function NoteEditor<Props extends NoteEditorProps>({
  editorRef,
  focusOnOpen,
  html,
  label,
  noteId,
  onEditingChange,
  onHtmlChange,
  onReadOnlyInteraction,
  readOnly,
}: Readonly<Props>): React.JSX.Element {
  const [initialHtml] = useState(function sanitizeInitialHtml() {
    return sanitizeNoteHtml(html);
  });
  const saveTimeoutRef = useRef<number | null>(null);

  function saveFrom<EditorType extends HTMLElement>(editor: Readonly<EditorType>) {
    if (saveTimeoutRef.current !== null) {
      window.clearTimeout(saveTimeoutRef.current);
      saveTimeoutRef.current = null;
    }
    if (!readOnly) onHtmlChange(noteId, editor.innerHTML);
  }

  function saveNow() {
    const editor = editorRef.current;
    if (editor?.dataset["noteId"] === noteId) saveFrom(editor);
  }

  function scheduleSave() {
    if (saveTimeoutRef.current !== null) window.clearTimeout(saveTimeoutRef.current);
    saveTimeoutRef.current = window.setTimeout(saveNow, saveDelayMilliseconds);
  }

  const savePendingChanges = useEffectEvent(function savePendingChanges<
    EditorType extends HTMLElement,
  >(editor: Readonly<EditorType>) {
    if (saveTimeoutRef.current !== null) saveFrom(editor);
  });
  const focusOpenedNote = useEffectEvent(function focusOpenedNote<EditorType extends HTMLElement>(
    editor: Readonly<EditorType>,
  ) {
    if (!focusOnOpen || readOnly) return;
    editor.focus({ preventScroll: true });
    placeCaretAtEnd(editor);
  });

  useLayoutEffect(
    function manageEditorLifecycle(): (() => void) | undefined {
      const editor = editorRef.current;
      if (!editor) return undefined;
      const activeEditor: HTMLElement = editor;
      if (!editor.hasChildNodes()) editor.innerHTML = initialHtml;
      prepareEditingCommands();
      focusOpenedNote(activeEditor);
      function saveOnPageHide() {
        savePendingChanges(activeEditor);
      }
      function saveWhenHidden() {
        if (document.visibilityState === "hidden") savePendingChanges(activeEditor);
      }
      window.addEventListener("pagehide", saveOnPageHide);
      document.addEventListener("visibilitychange", saveWhenHidden);
      return function saveBeforeUnmount() {
        window.removeEventListener("pagehide", saveOnPageHide);
        document.removeEventListener("visibilitychange", saveWhenHidden);
        savePendingChanges(activeEditor);
      };
    },
    [editorRef, initialHtml],
  );

  async function insertImageFiles(files: readonly File[]) {
    const images = await Promise.all(
      files.map(function mapPrepareNoteImageOrSkip(entryValue) {
        return prepareNoteImageOrSkip(entryValue);
      }),
    );
    if (editorRef.current?.dataset["noteId"] !== noteId) return;
    for (const image of images) {
      if (image && isSafeNoteImageSource(image.source)) insertImage(image);
    }
    scheduleSave();
  }

  function toggleChecklistItem<EventType extends PointerEvent<HTMLDivElement>>(
    event: Readonly<EventType>,
  ) {
    const target = event.target instanceof Element ? event.target : null;
    const item = target?.closest("li");
    if (item?.parentElement?.dataset["type"] !== "checklist") return false;
    const itemBounds = item.getBoundingClientRect();
    if (event.clientX - itemBounds.left > checklistHitWidth) return false;
    event.preventDefault();
    if (readOnly) {
      onReadOnlyInteraction();
      return true;
    }
    item.dataset["checked"] = item.dataset["checked"] === "true" ? "false" : "true";
    if ("vibrate" in navigator) navigator.vibrate(6);
    scheduleSave();
    return true;
  }

  function handlePaste<EventType extends ClipboardEvent<HTMLDivElement>>(
    event: Readonly<EventType>,
  ) {
    if (readOnly) return;
    const imageFiles = Array.from(event.clipboardData.files).filter(function isImage(file) {
      return file.type.startsWith("image/");
    });
    event.preventDefault();
    if (imageFiles.length > 0) {
      void insertImageFiles(imageFiles);
      return;
    }
    const pastedHtml = event.clipboardData.getData("text/html");
    if (pastedHtml) {
      insertSanitizedHtml(sanitizeNoteHtml(pastedHtml));
      return;
    }
    insertPlainText(event.clipboardData.getData("text/plain"));
  }

  function handleDrop<EventType extends DragEvent<HTMLDivElement>>(event: Readonly<EventType>) {
    if (readOnly) return;
    const imageFiles = Array.from(event.dataTransfer.files).filter(function isImage(file) {
      return file.type.startsWith("image/");
    });
    if (imageFiles.length === 0) return;
    event.preventDefault();
    const caret =
      "caretPositionFromPoint" in document
        ? document.caretPositionFromPoint(event.clientX, event.clientY)
        : null;
    if (caret) {
      const range = document.createRange();
      range.setStart(caret.offsetNode, caret.offset);
      range.collapse(true);
      window.getSelection()?.removeAllRanges();
      window.getSelection()?.addRange(range);
    }
    void insertImageFiles(imageFiles);
  }

  return (
    <Text
      as="div"
      ref={editorRef}
      role={readOnly ? "document" : "textbox"}
      aria-multiline={readOnly ? undefined : true}

      aria-label={label}
      tabIndex={0}
      contentEditable={!readOnly}
      spellCheck
      data-note-id={noteId}
      className={cn(noteContentClassName, "min-h-full px-5 pt-1 pb-40")}

      onFocus={function startEditing<EventType extends React.FocusEvent<HTMLDivElement>>(
        event: Readonly<EventType>,
      ) {
        onEditingChange(true, event.timeStamp);
      }}
      onBlur={function stopEditing<EventType extends React.FocusEvent<HTMLDivElement>>(
        event: Readonly<EventType>,
      ) {
        saveNow();
        onEditingChange(false, event.timeStamp);
      }}
      onInput={function handleInput<EventType extends React.InputEvent<HTMLDivElement>>(
        event: Readonly<EventType>,
      ) {
        const editor = event.currentTarget;
        if (event.nativeEvent.inputType === "insertParagraph") {
          normalizeChecklistItem(editor);
        }
        ensureTitleLine(editor);
        scheduleSave();
      }}
      onPointerDown={function handlePointerDown<
        EventType extends React.PointerEvent<HTMLDivElement>,
      >(event: Readonly<EventType>) {
        if (toggleChecklistItem(event)) return;
        if (readOnly) onReadOnlyInteraction();
      }}
      onKeyDown={function handleKeyDown<EventType extends React.KeyboardEvent<HTMLDivElement>>(
        event: Readonly<EventType>,
      ) {
        if (event.key !== "Tab") return;
        const editor = event.currentTarget;
        const selectionNode = window.getSelection()?.anchorNode;
        const element =
          selectionNode instanceof Element ? selectionNode : selectionNode?.parentElement;
        if (!element?.closest("li")) return;
        event.preventDefault();
        changeIndent(editor, event.shiftKey ? "decrease" : "increase");
        scheduleSave();
      }}
      onPaste={handlePaste}
      onDrop={handleDrop}
    />
  );
}
