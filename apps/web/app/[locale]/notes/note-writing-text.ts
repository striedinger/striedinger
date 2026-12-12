import { insertPlainText } from "./note-commands";
interface TextSegment {
  readonly node: Text;
  readonly text: string;
  readonly textStart: number;
  readonly nodeStart: number;
  readonly nodeEnd: number;
}

export interface NoteTextSnapshot {
  readonly segments: readonly TextSegment[];
  readonly text: string;
}

const blockSelector = "p, h1, h2, h3, pre, li, blockquote, div, ul, ol";

export function readNoteText<EditorType extends HTMLElement, RangeType extends Range>(
  editor: Readonly<EditorType>,
  range: Readonly<RangeType> | null,
): NoteTextSnapshot {
  const segments: TextSegment[] = [];
  let text = "";
  const walker = document.createTreeWalker(editor, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (range && !range.intersectsNode(node)) continue;
    if (node instanceof Element) {
      const startsLine = node.matches(blockSelector) || node.tagName === "BR";
      if (startsLine && text && !text.endsWith("\n")) text += "\n";
      continue;
    }
    if (!(node instanceof Text)) continue;
    const nodeStart = range?.startContainer === node ? range.startOffset : 0;
    const nodeEnd = range?.endContainer === node ? range.endOffset : node.data.length;
    if (nodeEnd <= nodeStart) continue;
    const segmentText = node.data.slice(nodeStart, nodeEnd);
    segments.push({ node, nodeEnd, nodeStart, text: segmentText, textStart: text.length });
    text += segmentText;
  }
  return { segments, text: text.trim() === "" ? "" : text };
}

function findPosition<SegmentsType extends TextSegment>(
  segments: readonly Readonly<SegmentsType>[],
  index: number,
  isEnd: boolean,
) {
  return segments.find(function containsIndex<SegmentType extends TextSegment>(
    segment: Readonly<SegmentType>,
  ) {
    const length = segment.nodeEnd - segment.nodeStart;
    return isEnd
      ? index > segment.textStart && index <= segment.textStart + length
      : index >= segment.textStart && index < segment.textStart + length;
  });
}

function insertTextAt<RangeType extends Range>(range: Readonly<RangeType>, text: string) {
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);

  insertPlainText(text);
}

export function applyNoteCorrections<
  EditorType extends HTMLElement,
  SnapshotType extends NoteTextSnapshot,
>(
  editor: Readonly<EditorType>,
  snapshot: Readonly<SnapshotType>,
  corrections: readonly Readonly<ProofreadCorrection>[],
) {
  editor.focus({ preventScroll: true });
  let applied = 0;
  const latestFirst = corrections.toSorted(function compareStarts(first, second) {
    return second.startIndex - first.startIndex;
  });
  for (const correction of latestFirst) {
    const start = findPosition(snapshot.segments, correction.startIndex, false);
    const end =
      correction.endIndex === correction.startIndex
        ? start
        : findPosition(snapshot.segments, correction.endIndex, true);
    if (!start || start !== end || !isUnchanged(start)) continue;
    const range = document.createRange();
    range.setStart(start.node, start.nodeStart + correction.startIndex - start.textStart);
    range.setEnd(start.node, start.nodeStart + correction.endIndex - start.textStart);
    insertTextAt(range, correction.correction);
    applied += 1;
  }
  return applied;
}

function isUnchanged<SegmentType extends TextSegment>(segment: Readonly<SegmentType>) {
  return (
    segment.node.isConnected &&
    segment.node.data.slice(segment.nodeStart, segment.nodeEnd) === segment.text
  );
}

export function replaceNoteText<EditorType extends HTMLElement, RangeType extends Range>(
  editor: Readonly<EditorType>,
  range: Readonly<RangeType> | null,
  text: string,
) {
  editor.focus({ preventScroll: true });
  const target = range?.cloneRange() ?? document.createRange();
  if (!range) target.selectNodeContents(editor);
  insertTextAt(target, text);
}

export function canReplaceNoteText<EditorType extends HTMLElement, RangeType extends Range>(
  editor: Readonly<EditorType>,
  range: Readonly<RangeType> | null,
) {
  const content = range ? range.cloneContents() : editor;
  return !content.querySelector("img, [data-type='checklist'], li[data-checked]");
}
