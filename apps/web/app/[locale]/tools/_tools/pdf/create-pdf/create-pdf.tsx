"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useEffect, useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { StandardFontFamily } from "../documents-shared/pdf-css-fonts";
import type { PdfOutput } from "../documents-shared/pdf-output";
import type { PrintPaper } from "../documents-shared/print-paper";
import type { CreatePdfMessageKey } from "./create-pdf-messages";

import { iosFilledButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosFloatingActionBar } from "../../../../../../components/ios/ios-floating-action-bar";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { ToolFileButton } from "../../../../../../components/tools/tool-file-button";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolNumberRow } from "../../../../../../components/tools/tool-number-row";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { ToolTextPane } from "../../../../../../components/tools/tool-text-pane";
import { consumeResult } from "../../../../../../lib/consume-result";
import { useDebouncedValue } from "../../../../../../lib/tools/use-debounced-value";
import { HtmlPreviewFrame } from "../documents-shared/html-preview-frame";
import { getCssFontFamily } from "../documents-shared/pdf-css-fonts";
import { createPdfOutput, downloadPdfOutput } from "../documents-shared/pdf-output";
import { PdfOutputPreview } from "../documents-shared/pdf-output-preview";
import { PdfResultSection } from "../documents-shared/pdf-result-section";
import { getPageSizeCss, getPaperPoints, printPapers } from "../documents-shared/print-paper";
import { millimetersToPoints } from "../documents-shared/units";
import { isWinAnsiText } from "../documents-shared/win-ansi";

type SourceMode = "text" | "markdown" | "html";

interface CreatePdfProps {
  readonly locale: string;
  readonly messages: ToolMessages<CreatePdfMessageKey>;
}

const maximumInputLength = 2_000_000;

export function CreatePdf({ locale, messages }: CreatePdfProps): React.JSX.Element {
  const [mode, setMode] = useState<SourceMode>("markdown");
  const [input, setInput] = useState("");
  const [title, setTitle] = useState("");
  const [paper, setPaper] = useState<PrintPaper>(locale === "en" ? "Letter" : "A4");
  const [landscape, setLandscape] = useState(false);
  const [margin, setMargin] = useState(20);
  const [family, setFamily] = useState<StandardFontFamily>("helvetica");
  const [fontSize, setFontSize] = useState(11);
  const [lineHeight, setLineHeight] = useState(1.4);
  const [pageNumbers, setPageNumbers] = useState(true);
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState("");
  const [output, setOutput] = useState<PdfOutput>();
  const [printDocument, setPrintDocument] = useState<{
    readonly html: string;
    readonly key: string;
  }>();
  const debouncedInput = useDebouncedValue(input, 300);
  const marginMillimeters = Number.isFinite(margin) ? Math.min(Math.max(margin, 0), 80) : 20;
  const usesPrintRoute = mode !== "text" || !isWinAnsiText(input);
  const documentTitle = title.trim() || messages.Document;
  const printKey = [
    mode,
    debouncedInput,
    documentTitle,
    paper,
    landscape,
    marginMillimeters,
    family,
    fontSize,
    lineHeight,
  ].join("|");

  useEffect(
    function buildPrintDocument(): (() => void) | undefined {
      if (!usesPrintRoute) return undefined;
      let cancelled = false;
      const key = [
        mode,
        debouncedInput,
        documentTitle,
        paper,
        landscape,
        marginMillimeters,
        family,
        fontSize,
        lineHeight,
      ].join("|");
      consumeResult(
        createHtmlDocument({
          family,
          fontSize,
          input: debouncedInput,
          landscape,
          lineHeight,
          locale,
          marginMillimeters,
          mode,
          paper,
          title: documentTitle,
        }),
        function keepDocument(html) {
          if (!cancelled) setPrintDocument({ html, key });
        },
      ).catch(function ignoreFailure() {});
      return function cancel() {
        cancelled = true;
      };
    },
    [
      debouncedInput,
      documentTitle,
      family,
      fontSize,
      landscape,
      lineHeight,
      locale,
      marginMillimeters,
      mode,
      paper,
      usesPrintRoute,
    ],
  );

  function changed<Value>(update: (value: Value) => void) {
    return function applyChange(value: Value) {
      update(value);
      setOutput(undefined);
    };
  }

  async function openFile(files: readonly File[]) {
    const [file] = files;
    if (!file) return;
    try {
      const text = await file.text();
      setInput(text.slice(0, maximumInputLength));
      if (!title) setTitle(file.name.replace(/\.[^.]+$/u, ""));
      if (/\.html?$/iu.test(file.name)) setMode("html");
      else if (/\.(?:md|markdown)$/iu.test(file.name)) setMode("markdown");
      else setMode("text");
      setOutput(undefined);
      setError("");
    } catch {
      setError(messages["This file could not be read."]);
    }
  }

  async function createPdf() {
    if (isProcessing) return;
    setIsProcessing(true);
    setError("");
    try {
      if (usesPrintRoute) {
        const { printHtmlDocument } = await import("../documents-shared/print-html");
        await printHtmlDocument(
          printDocument?.key === printKey && input === debouncedInput
            ? printDocument.html
            : await createHtmlDocument({
                family,
                fontSize,
                input,
                landscape,
                lineHeight,
                locale,
                marginMillimeters,
                mode,
                paper,
                title: documentTitle,
              }),
        );
        return;
      }
      const { textToPdf } = await import("./text-to-pdf");
      const size = getPaperPoints(paper, landscape);
      const bytes = await textToPdf(input, {
        family,
        fontSize,
        lineHeight,
        margin: millimetersToPoints(marginMillimeters),
        pageHeight: size.height,
        pageNumbers,
        pageWidth: size.width,
        title: documentTitle,
      });
      setOutput(createPdfOutput(bytes, documentTitle, "document"));
    } catch {
      setError(messages["Something went wrong. Try again."]);
    } finally {
      setIsProcessing(false);
    }
  }

  const placeholder =
    mode === "text"
      ? messages["Type or paste text"]
      : mode === "markdown"
        ? messages["Type or paste Markdown"]
        : messages["Type or paste HTML"];

  return (
    <div className="flex flex-col gap-6 pb-24">
      <IosSegmentedControl
        label={messages.Mode}
        value={mode}
        options={[
          { value: "text", label: messages["Plain Text"] },
          { value: "markdown", label: "Markdown" },
          { value: "html", label: "HTML" },
        ]}
        onChange={changed(setMode)}
      />
      <ToolTextPane
        heading={messages.Input}
        value={input}
        size="lg"
        monospace={mode !== "text"}
        maxLength={maximumInputLength}
        placeholder={placeholder}
        action={
          <ToolFileButton
            accept=".txt,.md,.markdown,.html,.htm,text/plain,text/markdown,text/html"
            label={messages["Open File"]}
            onFiles={function chooseFile(files) {
              void openFile(files);
            }}
          />
        }
        footer={
          mode === "text"
            ? messages["Everything runs on this device. Nothing is uploaded."]
            : messages[
                "Scripts, forms, and images from the web are removed. Only embedded images are kept."
              ]
        }
        onChange={function changeInput(value) {
          setInput(value);
          setOutput(undefined);
        }}
      />
      <IosListSection className="px-0" header={messages.Options}>
        <ToolTextInputRow
          label={messages.Title}
          placeholder={messages.Document}
          value={title}
          onChange={changed(setTitle)}
        />
        <ToolSelectRow<PrintPaper>
          label={messages["Page size"]}
          value={paper}
          options={printPapers.map(function createOption(name) {
            return {
              value: name,
              label: name === "Letter" ? messages.Letter : name === "Legal" ? messages.Legal : name,
            };
          })}
          onChange={changed(setPaper)}
        />
        <ToolSelectRow
          label={messages.Orientation}
          value={landscape ? "landscape" : "portrait"}
          options={[
            { value: "portrait", label: messages.Portrait },
            { value: "landscape", label: messages.Landscape },
          ]}
          onChange={function changeOrientation(value) {
            setLandscape(value === "landscape");
            setOutput(undefined);
          }}
        />
        <ToolNumberRow
          label={messages.Margins}
          unit="mm"
          min={0}
          max={80}
          value={margin}
          onChange={changed(setMargin)}
        />
        {mode === "text" ? (
          <>
            <ToolSelectRow<StandardFontFamily>
              label={messages.Font}
              value={family}
              options={[
                { value: "helvetica", label: "Helvetica" },
                { value: "times", label: "Times" },
                { value: "courier", label: "Courier" },
              ]}
              onChange={changed(setFamily)}
            />
            <ToolSliderRow
              label={messages["Font Size"]}
              min={6}
              max={36}
              value={fontSize}
              formatValue={formatPoints}
              onChange={changed(setFontSize)}
            />
            <ToolSliderRow
              label={messages["Line Spacing"]}
              min={1}
              max={2.5}
              step={0.1}
              value={lineHeight}
              formatValue={formatMultiple}
              onChange={changed(setLineHeight)}
            />
            {usesPrintRoute ? null : (
              <IosSwitchRow
                label={messages["Page Numbers"]}
                checked={pageNumbers}
                onCheckedChange={changed(setPageNumbers)}
              />
            )}
          </>
        ) : null}
      </IosListSection>
      {usesPrintRoute ? (
        <>
          <Text className="px-5 text-ios-footnote text-ios-secondary-label">
            {mode === "text" && input
              ? `${messages["This text has characters the standard PDF fonts cannot show, so it is printed through your browser instead."]} `
              : ""}
            {
              messages[
                "Your browser's print dialog opens next. Choose “Save as PDF” as the destination to get a PDF whose text is selectable in any language."
              ]
            }
          </Text>
          {printDocument && debouncedInput ? (
            <section className="flex flex-col gap-2">
              <Text
                as="h2"
                className="px-5 text-ios-subheadline font-semibold text-ios-secondary-label"
              >
                {messages.Preview}
              </Text>
              <HtmlPreviewFrame html={printDocument.html} title={messages.Preview} />
            </section>
          ) : null}
        </>
      ) : null}
      {error ? (
        <Text role="alert" className="px-5 text-ios-footnote text-ios-red">
          {error}
        </Text>
      ) : null}
      {output ? (
        <>
          <PdfResultSection
            heading={messages.Result}
            downloadLabel={messages.Download}
            name={output.name}
            size={output.blob.size}
            onDownload={function download() {
              downloadPdfOutput(output);
            }}
          />
          <PdfOutputPreview
            bytes={output.bytes}
            heading={messages.Preview}
            pageLabel={function labelPage(pageNumber) {
              return formatMessage(messages["Page {number}"], { number: pageNumber });
            }}
          />
        </>
      ) : null}
      <IosFloatingActionBar>
        <button
          type="button"
          disabled={isProcessing || !input.trim()}
          className={cn(iosFilledButtonClassName, "pointer-events-auto w-full max-w-sm")}
          onClick={function startCreating() {
            void createPdf();
          }}
        >
          {isProcessing
            ? messages["Processing…"]
            : usesPrintRoute
              ? messages["Print to PDF"]
              : messages["Create PDF"]}
        </button>
      </IosFloatingActionBar>
    </div>
  );
}

interface HtmlDocumentParameters {
  readonly family: StandardFontFamily;
  readonly fontSize: number;
  readonly input: string;
  readonly landscape: boolean;
  readonly lineHeight: number;
  readonly locale: string;
  readonly marginMillimeters: number;
  readonly mode: SourceMode;
  readonly paper: PrintPaper;
  readonly title: string;
}

async function createHtmlDocument(parameters: HtmlDocumentParameters) {
  const { createPrintDocument, escapeText, sanitizeHtml } =
    await import("../documents-shared/print-html");
  let body: string;
  let extraCss = "";
  if (parameters.mode === "markdown") {
    const { marked } = await import("marked");
    body = sanitizeHtml(marked.parse(parameters.input, { async: false, gfm: true }));
  } else if (parameters.mode === "html") {
    body = sanitizeHtml(parameters.input);
  } else {
    body = `<pre class="plain-text">${escapeText(parameters.input)}</pre>`;
    extraCss = `.plain-text { font-family: ${getCssFontFamily(parameters.family)}; font-size: ${parameters.fontSize}pt; line-height: ${parameters.lineHeight}; white-space: pre-wrap; background: none; padding: 0; border-radius: 0; }`;
  }
  return createPrintDocument(body, {
    extraCss,
    language: parameters.locale,
    margin: `${parameters.marginMillimeters}mm`,
    size: getPageSizeCss(parameters.paper, parameters.landscape),
    title: parameters.title,
  });
}

function formatPoints(value: number) {
  return `${value} pt`;
}

function formatMultiple(value: number) {
  return `${value.toFixed(1)}×`;
}
