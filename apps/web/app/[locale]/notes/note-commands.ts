import type { PreparedNoteImage } from "./note-image";

import { hasText } from "../../../lib/values";
import { isSafeNoteImageSource } from "./note-html";

export type NoteBlockStyle = "h1" | "h2" | "h3" | "p" | "pre";
export type NoteInlineStyle = "bold" | "italic" | "underline" | "strikeThrough";
export type NoteListStyle = "bulleted" | "dashed" | "numbered";

export interface NoteFormatState {
  readonly blockStyle: NoteBlockStyle | null;
  readonly blockQuote: boolean;
  readonly bold: boolean;
  readonly checklist: boolean;
  readonly inList: boolean;
  readonly italic: boolean;
  readonly listStyle: NoteListStyle | null;
  readonly strikeThrough: boolean;
  readonly underline: boolean;
}

export const emptyFormatState: NoteFormatState = {
  blockStyle: null,
  blockQuote: false,
  bold: false,
  checklist: false,
  inList: false,
  italic: false,
  listStyle: null,
  strikeThrough: false,
  underline: false,
};

interface EditingCommands {
  readonly execCommand?: (command: string, showUI: boolean, value?: string) => boolean;
  readonly queryCommandState?: (command: string) => boolean;
}

function runCommand(command: string, value?: string) {
  const editing: EditingCommands = document;
  if (typeof editing.execCommand === "function" && editing.execCommand(command, false, value))
    return true;
  const selection = window.getSelection();
  if (
    !selection ||
    selection.rangeCount === 0 ||
    value === undefined ||
    (command !== "insertText" && command !== "insertHTML")
  )
    return false;
  const range = selection.getRangeAt(0);
  const content =
    command === "insertText"
      ? document.createTextNode(value)
      : range.createContextualFragment(value);
  const end = content instanceof Text ? content : content.lastChild;
  range.deleteContents();
  range.insertNode(content);
  if (end) {
    range.setStartAfter(end);
    range.collapse(true);
    selection.removeAllRanges();
    selection.addRange(range);
  }
  return true;
}

function queryCommandState(command: string) {
  const editing: EditingCommands = document;
  try {
    return editing.queryCommandState?.(command) ?? false;
  } catch {
    return false;
  }
}

export function prepareEditingCommands() {
  runCommand("defaultParagraphSeparator", "p");
  runCommand("styleWithCSS", "false");
}

function getSelectionElement<EditorType extends HTMLElement>(
  editor: Readonly<EditorType>,
): Element | null {
  const selection = window.getSelection();
  const anchor = selection?.anchorNode;
  if (!anchor || !editor.contains(anchor)) return null;
  return anchor instanceof Element ? anchor : anchor.parentElement;
}

function closestWithin<ElementType extends Element, EditorType extends HTMLElement>(
  element: Readonly<ElementType> | null,
  selector: string,
  editor: Readonly<EditorType>,
) {
  const match = element?.closest<HTMLElement>(selector);
  return match && editor.contains(match) && match !== editor ? match : null;
}

export function readFormatState<EditorType extends HTMLElement>(
  editor: Readonly<EditorType>,
): NoteFormatState {
  const element = getSelectionElement(editor);
  if (!element) return emptyFormatState;
  const block = closestWithin(element, "h1, h2, h3, pre, p", editor);
  const list = closestWithin(element, "ul, ol", editor);
  const tag = block?.tagName.toLowerCase();
  const listType = list?.dataset["type"];
  return {
    blockStyle:
      tag === "h1" || tag === "h2" || tag === "h3" || tag === "pre" || tag === "p"
        ? tag
        : list
          ? null
          : "p",
    blockQuote: Boolean(closestWithin(element, "blockquote", editor)),
    bold: queryCommandState("bold"),
    checklist: listType === "checklist",
    inList: Boolean(list),
    italic: queryCommandState("italic"),
    listStyle: list
      ? list.tagName === "OL"
        ? "numbered"
        : listType === "dashed"
          ? "dashed"
          : listType === "checklist"
            ? null
            : "bulleted"
      : null,
    strikeThrough: queryCommandState("strikeThrough"),
    underline: queryCommandState("underline"),
  };
}

export function applyBlockStyle<EditorType extends HTMLElement>(
  editor: Readonly<EditorType>,
  blockStyle: NoteBlockStyle,
) {
  const list = closestWithin(getSelectionElement(editor), "ul, ol", editor);
  if (list) runCommand(list.tagName === "OL" ? "insertOrderedList" : "insertUnorderedList");
  runCommand("formatBlock", `<${blockStyle}>`);
}

export function toggleInlineStyle(inlineStyle: NoteInlineStyle) {
  runCommand(inlineStyle);
}

export function toggleBlockQuote<EditorType extends HTMLElement>(editor: Readonly<EditorType>) {
  const isQuoted = Boolean(closestWithin(getSelectionElement(editor), "blockquote", editor));
  runCommand("formatBlock", isQuoted ? "<p>" : "<blockquote>");
}

function getCurrentList<EditorType extends HTMLElement>(editor: Readonly<EditorType>) {
  return closestWithin(getSelectionElement(editor), "ul, ol", editor);
}

function markCurrentList<EditorType extends HTMLElement>(
  editor: Readonly<EditorType>,
  listType: "checklist" | "dashed" | null,
) {
  const list = getCurrentList(editor);
  if (list?.tagName !== "UL") return;
  if (listType) list.dataset["type"] = listType;
  else delete list.dataset["type"];
  for (const item of Array.from(list.children)) {
    if (!(item instanceof HTMLElement)) continue;
    if (listType === "checklist") {
      item.dataset["checked"] ??= "false";
    } else {
      delete item.dataset["checked"];
    }
  }
}

export function toggleList<EditorType extends HTMLElement>(
  editor: Readonly<EditorType>,
  listStyle: NoteListStyle,
) {
  const list = getCurrentList(editor);
  const currentStyle = list
    ? list.tagName === "OL"
      ? "numbered"
      : list.dataset["type"] === "dashed"
        ? "dashed"
        : list.dataset["type"] === "checklist"
          ? "checklist"
          : "bulleted"
    : null;

  if (currentStyle === listStyle) {
    runCommand(listStyle === "numbered" ? "insertOrderedList" : "insertUnorderedList");
    return;
  }
  const needsOrderedList = listStyle === "numbered";
  const hasOrderedList = currentStyle === "numbered";
  if (!list || needsOrderedList !== hasOrderedList) {
    if (list) runCommand(hasOrderedList ? "insertOrderedList" : "insertUnorderedList");
    clearHeadingForList(editor);
    runCommand(needsOrderedList ? "insertOrderedList" : "insertUnorderedList");
  }
  if (!needsOrderedList) markCurrentList(editor, listStyle === "dashed" ? "dashed" : null);
}

export function toggleChecklist<EditorType extends HTMLElement>(editor: Readonly<EditorType>) {
  const list = getCurrentList(editor);
  if (list?.dataset["type"] === "checklist") {
    runCommand("insertUnorderedList");
    return;
  }
  if (list?.tagName === "OL") runCommand("insertOrderedList");
  if (!list || list.tagName === "OL") {
    clearHeadingForList(editor);
    runCommand("insertUnorderedList");
  }
  markCurrentList(editor, "checklist");
}

function clearHeadingForList<EditorType extends HTMLElement>(editor: Readonly<EditorType>) {
  const heading = closestWithin(getSelectionElement(editor), "h1, h2, h3, pre", editor);
  if (heading) runCommand("formatBlock", "<p>");
}

export function changeIndent<EditorType extends HTMLElement>(
  editor: Readonly<EditorType>,
  direction: "increase" | "decrease",
) {
  if (!getCurrentList(editor)) return;
  runCommand(direction === "increase" ? "indent" : "outdent");
  const list = getCurrentList(editor);
  const parentList = list?.parentElement?.closest<HTMLElement>("ul, ol");
  if (list && parentList && list.tagName === "UL" && parentList.tagName === "UL") {
    const parentType = parentList.dataset["type"];
    markCurrentList(
      editor,
      parentType === "checklist" || parentType === "dashed" ? parentType : null,
    );
  }
}

export function normalizeChecklistItem<EditorType extends HTMLElement>(
  editor: Readonly<EditorType>,
) {
  const item = closestWithin(getSelectionElement(editor), "li", editor);
  if (item?.parentElement?.dataset["type"] === "checklist") {
    item.dataset["checked"] = "false";
  }
}

export function insertImage({ source, thumbnail }: PreparedNoteImage) {
  const thumbnailAttribute =
    hasText(thumbnail) && isSafeNoteImageSource(thumbnail) ? ` data-thumbnail="${thumbnail}"` : "";
  runCommand("insertHTML", `<img src="${source}"${thumbnailAttribute} alt=""><p><br></p>`);
}

export function insertSanitizedHtml(html: string) {
  runCommand("insertHTML", html);
}

export function insertPlainText(text: string) {
  runCommand("insertText", text);
}

export function ensureTitleLine<EditorType extends HTMLElement>(editor: Readonly<EditorType>) {
  if (editor.childElementCount > 1) return;
  if (editor.textContent || editor.querySelector("img, li")) return;
  if (editor.firstElementChild?.tagName === "H1") return;
  runCommand("formatBlock", "<h1>");
}

export function undoEditing() {
  runCommand("undo");
}

export function placeCaretAtEnd<EditorType extends HTMLElement>(editor: Readonly<EditorType>) {
  const range = document.createRange();
  range.selectNodeContents(editor);
  range.collapse(false);
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

export function startNewLineAtEnd<EditorType extends HTMLElement>(editor: Readonly<EditorType>) {
  const lastBlock = editor.lastElementChild;
  const lastBlockIsEmpty =
    lastBlock && !lastBlock.textContent.trim() && !lastBlock.querySelector("img");
  if (!lastBlockIsEmpty || lastBlock.tagName !== "P") {
    const paragraph = document.createElement("p");
    paragraph.append(document.createElement("br"));
    editor.append(paragraph);
  }
  placeCaretAtEnd(editor);
}
