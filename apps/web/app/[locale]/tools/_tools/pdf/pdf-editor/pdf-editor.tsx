"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useEffect, useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { PdfOutput } from "../documents-shared/pdf-output";
import type { PdfImageAsset } from "../documents-shared/read-image-for-pdf";
import type { PdfSource } from "../documents-shared/read-pdf-source";
import type { ViewRect } from "../pdf-redact/redaction-geometry";
import type { ResizeHandle } from "./editor-geometry";
import type { EditorObject, MarkupKind, ShapeKind, TextObject } from "./editor-objects";
import type { PageGesture } from "./editor-page";
import type { FormField, FormValues } from "./form-fields";
import type { PdfEditorMessageKey } from "./pdf-editor-messages";
import type * as SaveEditedPdfModule from "./save-edited-pdf";
import type { SaveReport } from "./save-edited-pdf";

import {
  iosChipButtonClassName,
  iosFilledButtonClassName,
} from "../../../../../../components/ios/ios-button-styles";
import { IosFloatingActionBar } from "../../../../../../components/ios/ios-floating-action-bar";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { ToolFileButton } from "../../../../../../components/tools/tool-file-button";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { consumeResult } from "../../../../../../lib/consume-result";
import { ownKeys } from "../../../../../../lib/values";
import { PageStepper } from "../documents-shared/page-stepper";
import { createPdfOutput, downloadPdfOutput } from "../documents-shared/pdf-output";
import { PdfResultSection } from "../documents-shared/pdf-result-section";
import { PdfSourceSection } from "../documents-shared/pdf-source-section";
import { readImageForPdf } from "../documents-shared/read-image-for-pdf";
import { usePdfPageSizes } from "../documents-shared/use-pdf-page-sizes";
import { usePdfSource } from "../documents-shared/use-pdf-source";
import { usePdfjsDocument } from "../shared/use-pdfjs-document";
import { getLineEnds, normalizeStroke, rectFromPoints, smoothStroke } from "./editor-geometry";
import { noteSize } from "./editor-objects";
import { EditorPage } from "./editor-page";
import { FormFieldsSection } from "./form-fields-section";
import { measureTextBox } from "./measure-text-box";
import { ObjectInspector } from "./object-inspector";
import { SignatureSection } from "./signature-section";

interface PdfEditorProps {
  readonly messages: ToolMessages<PdfEditorMessageKey>;
}

type EditorTool =
  | "select"
  | "text"
  | "signature"
  | MarkupKind
  | "ink"
  | ShapeKind
  | "note"
  | "whiteout";

const toolLabels = {
  arrow: "Arrow",
  ellipse: "Ellipse",
  highlight: "Highlight",
  ink: "Draw",
  line: "Line",
  note: "Comment",
  rectangle: "Rectangle",
  select: "Select",
  signature: "Signature",
  strikeout: "Strikeout",
  text: "Text",
  underline: "Underline",
  whiteout: "Whiteout",
} as const satisfies Record<EditorTool, PdfEditorMessageKey>;

const toolHints = {
  arrow: "Drag on the page to draw the shape.",
  ellipse: "Drag on the page to draw the shape.",
  highlight: "Drag across the text to mark.",
  ink: "Draw on the page.",
  line: "Drag on the page to draw the shape.",
  note: "Tap the page where the comment should go.",
  rectangle: "Drag on the page to draw the shape.",
  select:
    "Tap an item to select it, then drag it to move it or drag a corner to resize it. Arrow keys nudge it and Delete removes it.",
  signature: "Signatures stay in this tab's memory and are never stored.",
  strikeout: "Drag across the text to mark.",
  text: "Tap the page where the text box should go.",
  underline: "Drag across the text to mark.",
  whiteout: "Drag over anything you want to cover with white.",
} as const satisfies Record<EditorTool, PdfEditorMessageKey>;

const tools = ownKeys(toolLabels);

const defaultColors: Readonly<Record<string, string>> = {
  arrow: "#ff3b30",
  ellipse: "#ff3b30",
  highlight: "#ffd60a",
  ink: "#0a84ff",
  line: "#ff3b30",
  note: "#ffd60a",
  rectangle: "#ff3b30",
  strikeout: "#ff3b30",
  text: "#000000",
  underline: "#34c759",
};

const zoomLevels = [50, 75, 100, 125, 150, 200, 300] as const;

function isTypingTarget(target: EventTarget | null) {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || ["INPUT", "SELECT", "TEXTAREA"].includes(target.tagName))
  );
}

function fitTextBox(object: TextObject): TextObject {
  const box = measureTextBox(object.text || " ", object);
  return { ...object, rect: { ...object.rect, height: box.height, width: box.width } };
}

export function PdfEditor({ messages }: PdfEditorProps): React.JSX.Element {
  const pdf = usePdfSource();
  const source = pdf.source;
  const document = usePdfjsDocument(source?.bytes).document;
  const sizes = usePdfPageSizes(document);
  const [tool, setTool] = useState<EditorTool>("select");
  const [edits, setEdits] = useState<{
    readonly objects: readonly EditorObject[];
    readonly source: PdfSource;
  }>();
  const [selectedId, setSelectedId] = useState<string>();
  const [colors, setColors] = useState<Readonly<Record<string, string>>>(defaultColors);
  const [lineWidth, setLineWidth] = useState(2);
  const [pageIndex, setPageIndex] = useState(0);
  const [zoomIndex, setZoomIndex] = useState(2);
  const [form, setForm] = useState<{
    readonly fields: readonly FormField[];
    readonly source: PdfSource;
  }>();
  const [formValues, setFormValues] = useState<{
    readonly source: PdfSource;
    readonly values: FormValues;
  }>();
  const [flatten, setFlatten] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<{
    readonly output: PdfOutput;
    readonly report: SaveReport;
    readonly source: PdfSource;
  }>();
  const objects = source && edits?.source === source ? edits.objects : [];
  const fields = source && form?.source === source ? form.fields : [];
  const values = source && formValues?.source === source ? formValues.values : {};
  const output = result && result.source === source ? result : undefined;
  const pageCount = source?.pageCount ?? 0;
  const safePageIndex = Math.min(pageIndex, Math.max(0, pageCount - 1));
  const pageSize = sizes?.[safePageIndex];
  const selected = objects.find(function isSelected(object) {
    return object.id === selectedId;
  });
  const zoom = zoomLevels[zoomIndex] ?? 100;
  const hasChanges = objects.length > 0 || Object.keys(values).length > 0;

  useEffect(
    function readForm(): (() => void) | undefined {
      if (!source) return undefined;
      let cancelled = false;
      consumeResult(
        import("./save-edited-pdf").then(function readFields<
          ModuleType extends typeof SaveEditedPdfModule,
        >(module: Readonly<ModuleType>) {
          return module.loadFormFields(source.bytes);
        }),
        function keepFields(nextFields: readonly FormField[]) {
          if (!cancelled) setForm({ fields: nextFields, source });
        },
      ).catch(function ignoreFailure() {});
      return function cancel() {
        cancelled = true;
      };
    },
    [source],
  );

  function updateObjects(change: (previous: readonly EditorObject[]) => EditorObject[]) {
    if (!source) return;
    setResult(undefined);
    setEdits(function applyChange(previous) {
      return { objects: change(previous?.source === source ? previous.objects : []), source };
    });
  }

  function addObject(object: EditorObject) {
    updateObjects(function append(previous) {
      return [...previous, object];
    });
    setSelectedId(object.id);
  }

  function replaceObject(next: EditorObject) {
    if ("color" in next) {
      setColors(function rememberColor(previous) {
        return { ...previous, [next.kind]: next.color };
      });
    }
    if ("lineWidth" in next) setLineWidth(next.lineWidth);
    updateObjects(function replace(previous) {
      return previous.map(function swap(object) {
        if (object.id !== next.id) return object;
        return next.kind === "text" ? fitTextBox(next) : next;
      });
    });
  }

  function deleteObject(id: string) {
    updateObjects(function remove(previous) {
      return previous.filter(function keep(object) {
        return object.id !== id;
      });
    });
    setSelectedId(undefined);
  }

  function changeRect(id: string, rect: ViewRect, handle?: ResizeHandle) {
    updateObjects(function place(previous) {
      return previous.map(function move(object) {
        if (object.id !== id) return object;
        if (object.kind === "text" && handle) {
          const size = Math.min(Math.max(object.size * (rect.height / object.rect.height), 4), 200);
          return fitTextBox({ ...object, rect, size });
        }
        return { ...object, rect };
      });
    });
  }

  function placeImage(asset: PdfImageAsset, widthShare: number) {
    if (!pageSize) return;
    const width = Math.min(pageSize.width * widthShare, asset.width);
    const height = (width * asset.height) / asset.width;
    const fitted = Math.min(1, (pageSize.height * 0.8) / height);
    addObject({
      asset,
      id: crypto.randomUUID(),
      kind: "image",
      pageIndex: safePageIndex,
      rect: {
        height: height * fitted,
        left: (pageSize.width - width * fitted) / 2,
        top: (pageSize.height - height * fitted) / 2,
        width: width * fitted,
      },
    });
    setTool("select");
  }

  function handleGesture(gesture: PageGesture) {
    const id = crypto.randomUUID();
    const color = colors[tool] ?? "#000000";
    const rect = rectFromPoints(gesture.start, gesture.end);
    const isTap = rect.width < 4 && rect.height < 4;
    switch (tool) {
      case "select":
      case "signature": {
        return;
      }
      case "text": {
        addObject(
          fitTextBox({
            bold: false,
            color,
            family: "helvetica",
            id,
            italic: false,
            kind: "text",
            pageIndex: safePageIndex,
            rect: { height: 0, left: gesture.start[0], top: gesture.start[1], width: 0 },
            size: 14,
            text: messages["New text"],
          }),
        );
        setTool("select");
        return;
      }
      case "note": {
        addObject({
          color,
          id,
          kind: "note",
          pageIndex: safePageIndex,
          rect: {
            height: noteSize,
            left: gesture.start[0],
            top: gesture.start[1],
            width: noteSize,
          },
          text: "",
        });
        setTool("select");
        return;
      }
      case "ink": {
        if (gesture.points.length < 2) return;
        const stroke = normalizeStroke(smoothStroke(gesture.points), lineWidth);
        addObject({
          color,
          id,
          kind: "ink",
          lineWidth,
          pageIndex: safePageIndex,
          points: stroke.points,
          rect: stroke.rect,
        });
        return;
      }
      case "highlight":
      case "underline":
      case "strikeout": {
        if (isTap) return;
        addObject({ color, id, kind: tool, pageIndex: safePageIndex, rect });
        return;
      }
      case "whiteout": {
        if (isTap) return;
        addObject({ id, kind: "whiteout", pageIndex: safePageIndex, rect });
        return;
      }
      case "rectangle":
      case "ellipse":
      case "line":
      case "arrow": {
        if (isTap) return;
        const ends = getLineEnds(gesture.start, gesture.end);
        addObject({
          color,
          from: ends.from,
          id,
          kind: tool,
          lineWidth,
          pageIndex: safePageIndex,
          rect: { ...rect, height: Math.max(rect.height, 1), width: Math.max(rect.width, 1) },
          to: ends.to,
        });
      }
    }
  }

  useEffect(function listenForKeys() {
    function handleKey<EventType extends KeyboardEvent>(event: Readonly<EventType>) {
      if (!selected || !pageSize || isTypingTarget(event.target)) return;
      if (event.key === "Delete" || event.key === "Backspace") {
        event.preventDefault();
        deleteObject(selected.id);
        return;
      }
      const step = event.shiftKey ? 10 : 1;
      const offsets: Readonly<Record<string, readonly [number, number]>> = {
        ArrowDown: [0, step],
        ArrowLeft: [-step, 0],
        ArrowRight: [step, 0],
        ArrowUp: [0, -step],
      };
      const offset = offsets[event.key];
      if (!offset) return;
      event.preventDefault();
      changeRect(selected.id, {
        ...selected.rect,
        left: Math.min(
          Math.max(selected.rect.left + offset[0], 0),
          pageSize.width - selected.rect.width,
        ),
        top: Math.min(
          Math.max(selected.rect.top + offset[1], 0),
          pageSize.height - selected.rect.height,
        ),
      });
    }
    window.addEventListener("keydown", handleKey);
    return function stopListening() {
      window.removeEventListener("keydown", handleKey);
    };
  });

  async function addImageFile(files: readonly File[]) {
    const [file] = files;
    if (!file) return;
    try {
      placeImage(await readImageForPdf(file), 0.5);
    } catch {
      setError(messages["That image could not be read."]);
    }
  }

  async function save() {
    if (!source || isSaving) return;
    setIsSaving(true);
    setError("");
    setResult(undefined);
    try {
      const { saveEditedPdf } = await import("./save-edited-pdf");
      const saved = await saveEditedPdf(source.bytes, objects, values, { flatten });
      setResult({
        output: createPdfOutput(saved.bytes, source.file.name, "edited"),
        report: saved.report,
        source,
      });
    } catch {
      setError(messages["Something went wrong. Try again."]);
    } finally {
      setIsSaving(false);
    }
  }

  const pageObjects = objects.filter(function isOnPage(object) {
    return object.pageIndex === safePageIndex;
  });

  return (
    <div className="flex flex-col gap-6 pb-24">
      <PdfSourceSection messages={messages} pdf={pdf} disabled={isSaving} />
      {source ? (
        <>
          <section className="flex flex-col gap-2" aria-label={messages.Tools}>
            <Text
              as="h2"
              className="px-5 text-ios-subheadline font-semibold text-ios-secondary-label"
            >
              {messages.Tools}
            </Text>
            <div className="flex flex-wrap gap-2 px-4">
              {tools.map(function renderTool(name) {
                return (
                  <button
                    key={name}
                    type="button"
                    aria-pressed={tool === name}
                    className={cn(
                      iosChipButtonClassName,
                      tool === name && "bg-ios-tint text-white",
                    )}
                    onClick={function chooseTool() {
                      setTool(name);
                      if (name !== "select") setSelectedId(undefined);
                    }}
                  >
                    {messages[toolLabels[name]]}
                  </button>
                );
              })}
              <ToolFileButton
                accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
                label={messages["Add Image"]}
                onFiles={function addImage(files) {
                  void addImageFile(files);
                }}
              />
            </div>
            <Text aria-live="polite" className="px-5 text-ios-footnote text-ios-secondary-label">
              {messages[toolHints[tool]]}
            </Text>
          </section>
          {tool === "signature" ? (
            <SignatureSection
              labels={{
                add: messages["Add Signature"],
                clear: messages.Clear,
                color: messages.Color,
                draw: messages.Draw,
                failed: messages["That image could not be read."],
                heading: messages.Signature,
                name: messages["Your Name"],
                note: messages["Signatures stay in this tab's memory and are never stored."],
                pad: messages["Sign here"],
                type: messages.Type,
                upload: messages.Upload,
                uploadButton: messages["Choose Image"],
                uploadHint:
                  messages["Use a picture of your signature on a white or transparent background."],
              }}
              onAdd={function addSignature(asset) {
                placeImage(asset, 0.3);
              }}
            />
          ) : null}
          {document && pageSize ? (
            <section className="flex flex-col gap-3" aria-label={messages.Zoom}>
              <div className="flex flex-wrap items-center justify-between gap-3 px-4">
                <PageStepper
                  pageCount={pageCount}
                  pageIndex={safePageIndex}
                  previousLabel={messages["Previous Page"]}
                  nextLabel={messages["Next Page"]}
                  status={formatMessage(messages["Page {number} of {count}"], {
                    count: pageCount,
                    number: safePageIndex + 1,
                  })}
                  onChange={function changePage(index) {
                    setPageIndex(index);
                    setSelectedId(undefined);
                  }}
                />
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={zoomIndex === 0}
                    className={iosChipButtonClassName}
                    onClick={function zoomOut() {
                      setZoomIndex(zoomIndex - 1);
                    }}
                  >
                    {messages["Zoom Out"]}
                  </button>
                  <Text
                    as="span"
                    aria-live="polite"
                    className="w-12 text-center text-ios-subheadline text-ios-secondary-label tabular-nums"
                  >
                    {`${zoom}%`}
                  </Text>
                  <button
                    type="button"
                    disabled={zoomIndex === zoomLevels.length - 1}
                    className={iosChipButtonClassName}
                    onClick={function zoomIn() {
                      setZoomIndex(zoomIndex + 1);
                    }}
                  >
                    {messages["Zoom In"]}
                  </button>
                </div>
              </div>
              <div className="max-h-[80vh] overflow-auto rounded-ios-xl bg-ios-tertiary-fill p-4">
                <div
                  className="mx-auto max-w-none"
                  style={{ width: `min(${zoom}%, ${(pageSize.width * zoom) / 50}px)` }}
                >
                  <EditorPage
                    key={safePageIndex}
                    document={document}
                    pageNumber={safePageIndex + 1}
                    label={formatMessage(messages["Page {number}"], {
                      number: safePageIndex + 1,
                    })}
                    size={pageSize}
                    objects={pageObjects}
                    selectedId={selectedId}
                    selecting={tool === "select" || tool === "signature"}
                    freehand={tool === "ink"}
                    onSelect={setSelectedId}
                    onRectChange={changeRect}
                    onGesture={handleGesture}
                  />
                </div>
              </div>
            </section>
          ) : null}
          {selected ? (
            <ObjectInspector
              messages={messages}
              object={selected}
              onChange={replaceObject}
              onDelete={function deleteSelected() {
                deleteObject(selected.id);
              }}
            />
          ) : null}
          {fields.length > 0 ? (
            <FormFieldsSection
              fields={fields}
              messages={messages}
              values={values}
              onChange={function changeField(name, value) {
                setResult(undefined);
                setFormValues({ source, values: { ...values, [name]: value } });
              }}
            />
          ) : null}
          <IosListSection
            className="px-0"
            header={messages.Options}
            footer={
              messages[
                "Flattening makes the filled-in form part of the page so it can no longer be changed. Comments stay as comments."
              ]
            }
          >
            <IosSwitchRow
              label={messages["Flatten Form"]}
              checked={flatten}
              onCheckedChange={function changeFlatten(checked) {
                setFlatten(checked);
                setResult(undefined);
              }}
            />
          </IosListSection>
          {error ? (
            <Text role="alert" className="px-5 text-ios-footnote text-ios-red">
              {error}
            </Text>
          ) : null}
          {output ? (
            <PdfResultSection
              heading={messages.Result}
              downloadLabel={messages.Download}
              name={output.output.name}
              size={output.output.blob.size}
              footer={describeReport(output.report, messages)}
              onDownload={function download() {
                downloadPdfOutput(output.output);
              }}
            />
          ) : null}
          <IosFloatingActionBar>
            <button
              type="button"
              disabled={isSaving || (!hasChanges && !flatten)}
              className={cn(iosFilledButtonClassName, "pointer-events-auto w-full max-w-sm")}
              onClick={function startSaving() {
                void save();
              }}
            >
              {isSaving ? messages["Processing…"] : messages["Save PDF"]}
            </button>
          </IosFloatingActionBar>
        </>
      ) : null}
    </div>
  );
}

function describeReport(report: Readonly<SaveReport>, messages: ToolMessages<PdfEditorMessageKey>) {
  const notes = [
    report.formTextNeedsViewer
      ? messages[
          "Some form text uses characters the standard PDF font lacks, so the fields were left for the viewer to draw and were not flattened."
        ]
      : "",
    report.textAsImages > 0
      ? formatMessage(
          messages[
            "{count} text boxes were saved as images because the standard PDF fonts lack their characters."
          ],
          { count: report.textAsImages },
        )
      : "",
  ].filter(Boolean);
  return notes.length > 0 ? notes.join(" ") : undefined;
}
