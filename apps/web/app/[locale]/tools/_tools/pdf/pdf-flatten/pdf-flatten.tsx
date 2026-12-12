"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useEffect, useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { PdfOutput } from "../documents-shared/pdf-output";
import type { PdfSource } from "../documents-shared/read-pdf-source";
import type * as FlattenPdfModule from "./flatten-pdf";
import type { FieldKind, FlattenInventory, FlattenReport } from "./flatten-pdf";
import type { PdfFlattenMessageKey } from "./pdf-flatten-messages";

import { iosFilledButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosFloatingActionBar } from "../../../../../../components/ios/ios-floating-action-bar";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { IosValueRow } from "../../../../../../components/ios/ios-value-row";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { consumeResult } from "../../../../../../lib/consume-result";
import { canvasToBlob } from "../../../../../../lib/tools/images";
import { ownKeys } from "../../../../../../lib/values";
import { createPdfOutput, downloadPdfOutput } from "../documents-shared/pdf-output";
import { PdfResultSection } from "../documents-shared/pdf-result-section";
import { PdfSourceSection } from "../documents-shared/pdf-source-section";
import { usePdfSource } from "../documents-shared/use-pdf-source";

interface PdfFlattenProps {
  readonly messages: ToolMessages<PdfFlattenMessageKey>;
}

const fieldKindLabels = {
  button: "Buttons",
  checkbox: "Checkboxes",
  dropdown: "Dropdowns",
  list: "List Boxes",
  radio: "Radio Groups",
  signature: "Signatures",
  text: "Text Fields",
} as const satisfies Record<FieldKind, PdfFlattenMessageKey>;

const annotationLabels: Readonly<Record<string, PdfFlattenMessageKey>> = {
  Circle: "Shapes",
  FileAttachment: "Attachments",
  FreeText: "Text Boxes",
  Highlight: "Highlights",
  Ink: "Drawings",
  Line: "Shapes",
  PolyLine: "Shapes",
  Polygon: "Shapes",
  Square: "Shapes",
  Squiggly: "Underlines",
  Stamp: "Stamps",
  StrikeOut: "Strikeouts",
  Text: "Comments",
  Underline: "Underlines",
};

export function PdfFlatten({ messages }: PdfFlattenProps): React.JSX.Element {
  const pdf = usePdfSource();
  const source = pdf.source;
  const [inventory, setInventory] = useState<{
    readonly inventory: FlattenInventory;
    readonly source: PdfSource;
  }>();
  const [flattenForms, setFlattenForms] = useState(true);
  const [flattenAnnotations, setFlattenAnnotations] = useState(true);
  const [rasterize, setRasterize] = useState(false);
  const [dpi, setDpi] = useState(150);
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const [result, setResult] = useState<{
    readonly output: PdfOutput;
    readonly report: FlattenReport;
    readonly source: PdfSource;
  }>();
  const output = result && result.source === source ? result : undefined;
  const contents = inventory && inventory.source === source ? inventory.inventory : undefined;

  useEffect(
    function readInventory(): (() => void) | undefined {
      if (!source) return undefined;
      let cancelled = false;
      consumeResult(
        import("./flatten-pdf").then(function readModule<
          ModuleType extends typeof FlattenPdfModule,
        >(module: Readonly<ModuleType>) {
          return module.inventoryPdf(source.bytes);
        }),
        function keepInventory(nextInventory) {
          if (!cancelled) setInventory({ inventory: nextInventory, source });
        },
      ).catch(function ignoreFailure() {});
      return function cancel() {
        cancelled = true;
      };
    },
    [source],
  );

  async function flatten() {
    if (!source || isProcessing) return;
    setIsProcessing(true);
    setError("");
    setResult(undefined);
    try {
      const { flattenPdf } = await import("./flatten-pdf");
      let renderPage: Parameters<typeof flattenPdf>[2];
      let destroy: (() => Promise<void>) | undefined;
      if (rasterize) {
        const [{ openPdfjsDocument }, { releaseCanvas, renderPdfPage }] = await Promise.all([
          import("../shared/pdfjs-document"),
          import("../documents-shared/render-pdf-page"),
        ]);
        const document = await openPdfjsDocument(source.bytes);
        destroy = function destroyDocument() {
          return document.loadingTask.destroy();
        };
        renderPage = async function renderRasterPage(pageIndex) {
          setProgress(`${pageIndex + 1} / ${source.pageCount}`);
          const rendered = await renderPdfPage(document, pageIndex + 1, dpi / 72);
          try {
            const blob = await canvasToBlob(rendered.canvas, "image/jpeg", 0.9);
            return {
              bytes: new Uint8Array(await blob.arrayBuffer()),
              height: rendered.displayHeight,
              width: rendered.displayWidth,
            };
          } finally {
            releaseCanvas(rendered.canvas);
          }
        };
      }
      try {
        const flattened = await flattenPdf(
          source.bytes,
          { annotations: flattenAnnotations, forms: flattenForms },
          renderPage,
        );
        setResult({
          output: createPdfOutput(flattened.bytes, source.file.name, "flattened"),
          report: flattened.report,
          source,
        });
      } finally {
        await destroy?.();
      }
    } catch {
      setError(messages["Something went wrong. Try again."]);
    } finally {
      setIsProcessing(false);
      setProgress("");
    }
  }

  const contentRows = contents ? describeContents(contents, messages) : [];
  const reportRows = output ? describeContents(output.report, messages) : [];

  return (
    <div className="flex flex-col gap-6 pb-24">
      <PdfSourceSection messages={messages} pdf={pdf} disabled={isProcessing} />
      {source ? (
        <>
          {contents ? (
            <IosListSection
              className="px-0"
              header={messages["In This PDF"]}
              footer={
                contentRows.length === 0
                  ? messages[
                      "No form fields or annotations were found. Rasterizing can still flatten the pages."
                    ]
                  : undefined
              }
            >
              {contentRows.map(function renderRow(row) {
                return <IosValueRow key={row.label} label={row.label} value={String(row.count)} />;
              })}
            </IosListSection>
          ) : null}
          <IosListSection
            className="px-0"
            header={messages.Options}
            footer={
              rasterize
                ? messages[
                    "Rasterizing turns every page into an image, which flattens everything but makes text unselectable."
                  ]
                : messages[
                    "Annotations are drawn from their own appearance, so they look the same but can no longer be edited. Links stay clickable."
                  ]
            }
          >
            <IosSwitchRow
              label={messages["Flatten Form Fields"]}
              checked={rasterize || flattenForms}
              disabled={rasterize}
              onCheckedChange={setFlattenForms}
            />
            <IosSwitchRow
              label={messages["Flatten Annotations"]}
              checked={rasterize || flattenAnnotations}
              disabled={rasterize}
              onCheckedChange={setFlattenAnnotations}
            />
            <IosSwitchRow
              label={messages["Rasterize Pages"]}
              checked={rasterize}
              onCheckedChange={setRasterize}
            />
            {rasterize ? (
              <ToolSliderRow
                label={messages.Resolution}
                min={72}
                max={300}
                step={6}
                value={dpi}
                formatValue={formatDpi}
                onChange={setDpi}
              />
            ) : null}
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
              onDownload={function download() {
                downloadPdfOutput(output.output);
              }}
            >
              {output.report.rasterizedPages > 0 ? (
                <IosValueRow
                  label={messages["Pages Rasterized"]}
                  value={String(output.report.rasterizedPages)}
                />
              ) : (
                reportRows.map(function renderReportRow(row) {
                  return (
                    <IosValueRow
                      key={row.label}
                      label={`${messages.Flattened}: ${row.label}`}
                      value={String(row.count)}
                    />
                  );
                })
              )}
              {output.report.keptAnnotations > 0 ? (
                <IosValueRow
                  label={messages["Annotations Kept Without an Appearance"]}
                  value={String(output.report.keptAnnotations)}
                />
              ) : null}
            </PdfResultSection>
          ) : null}
          <IosFloatingActionBar>
            <button
              type="button"
              disabled={isProcessing || (!rasterize && !flattenForms && !flattenAnnotations)}
              className={cn(iosFilledButtonClassName, "pointer-events-auto w-full max-w-sm")}
              onClick={function startFlattening() {
                void flatten();
              }}
            >
              {isProcessing ? `${messages["Processing…"]} ${progress}` : messages["Flatten PDF"]}
            </button>
          </IosFloatingActionBar>
        </>
      ) : null}
    </div>
  );
}

function formatDpi(value: number) {
  return `${value} dpi`;
}

function describeContents(
  contents: FlattenInventory,
  messages: ToolMessages<PdfFlattenMessageKey>,
) {
  const rows: { readonly count: number; readonly label: string }[] = [];
  for (const kind of ownKeys(fieldKindLabels)) {
    const label = fieldKindLabels[kind];
    const count = contents.fields[kind];
    if (count > 0) rows.push({ count, label: messages[label] });
  }
  const annotationCounts = new Map<PdfFlattenMessageKey, number>();
  for (const [subtype, count] of Object.entries(contents.annotations)) {
    const label = annotationLabels[subtype] ?? "Other Annotations";
    annotationCounts.set(label, (annotationCounts.get(label) ?? 0) + count);
  }
  for (const [label, count] of annotationCounts) {
    if (count > 0) rows.push({ count, label: messages[label] });
  }
  return rows;
}
