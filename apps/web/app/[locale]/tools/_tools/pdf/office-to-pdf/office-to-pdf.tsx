"use client";
import type * as React from "react";

import { DocIcon } from "@workspace/icons/doc-icon";
import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useEffect, useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { PrintPaper } from "../documents-shared/print-paper";
import type * as ConvertOfficeModule from "./convert-office";
import type { OfficeConversion } from "./convert-office";
import type { OfficeToPdfMessageKey } from "./office-to-pdf-messages";

import { iosFilledButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosFileDropZone } from "../../../../../../components/ios/ios-file-drop-zone";
import { IosFloatingActionBar } from "../../../../../../components/ios/ios-floating-action-bar";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolFileButton } from "../../../../../../components/tools/tool-file-button";
import { ToolFilePicker } from "../../../../../../components/tools/tool-file-picker";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolNumberRow } from "../../../../../../components/tools/tool-number-row";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { consumeResult } from "../../../../../../lib/consume-result";
import { formatBytes } from "../../../../../../lib/format-bytes";
import { useDebouncedValue } from "../../../../../../lib/tools/use-debounced-value";
import { HtmlPreviewFrame } from "../documents-shared/html-preview-frame";
import { getPageSizeCss, printPapers } from "../documents-shared/print-paper";

interface OfficeToPdfProps {
  readonly locale: string;
  readonly messages: ToolMessages<OfficeToPdfMessageKey>;
}

const acceptedTypes =
  ".docx,.pptx,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.presentationml.presentation";
const maximumFileBytes = 200 * 1024 * 1024;

function getOfficeKind(file: File): "docx" | "pptx" | undefined {
  if (/\.docx$/iu.test(file.name)) return "docx";
  if (/\.pptx$/iu.test(file.name)) return "pptx";
  return undefined;
}

export function OfficeToPdf({ locale, messages }: OfficeToPdfProps): React.JSX.Element {
  const [file, setFile] = useState<File>();
  const [paper, setPaper] = useState<PrintPaper>(locale === "en" ? "Letter" : "A4");
  const [landscape, setLandscape] = useState(false);
  const [margin, setMargin] = useState(20);
  const [conversion, setConversion] = useState<{
    readonly conversion: OfficeConversion;
    readonly key: string;
  }>();
  const [failure, setFailure] = useState<{ readonly key: string; readonly message: string }>();
  const [isPrinting, setIsPrinting] = useState(false);
  const kind = file ? getOfficeKind(file) : undefined;
  const marginMillimeters = Number.isFinite(margin) ? Math.min(Math.max(margin, 0), 80) : 20;
  const pageOptions = useDebouncedValue(
    kind === "docx" ? `${paper}|${landscape ? "landscape" : "portrait"}|${marginMillimeters}` : "",
    300,
  );
  const conversionKey = file ? `${file.name}|${file.size}|${file.lastModified}|${pageOptions}` : "";
  const current = conversion?.key === conversionKey ? conversion.conversion : undefined;
  const error = file
    ? kind
      ? file.size > maximumFileBytes
        ? messages["This file could not be read."]
        : failure?.key === conversionKey
          ? failure.message
          : ""
      : messages[
          "Only DOCX and PPTX files are supported. Save older DOC and PPT files in the newer format first."
        ]
    : "";

  useEffect(
    function convert(): (() => void) | undefined {
      if (!file) return undefined;
      const officeKind = getOfficeKind(file);
      const key = `${file.name}|${file.size}|${file.lastModified}|${pageOptions}`;
      if (!officeKind || file.size > maximumFileBytes) return undefined;
      let cancelled = false;
      const [pageSizeName = "A4", orientation, marginValue = "20"] = pageOptions.split("|");
      const title = file.name.replace(/\.[^.]+$/u, "");
      consumeResult(
        import("./convert-office").then(function runConversion<
          ModuleType extends typeof ConvertOfficeModule,
        >(module: Readonly<ModuleType>) {
          return officeKind === "docx"
            ? module.convertDocx(file, {
                language: locale,
                margin: `${marginValue}mm`,
                size: getPageSizeCss(
                  printPapers.find(function matches(size) {
                    return size === pageSizeName;
                  }) ?? "A4",
                  orientation === "landscape",
                ),
                title,
              })
            : module.convertPptx(file, { language: locale, title });
        }),
        function keepConversion(result) {
          if (!cancelled) setConversion({ conversion: result, key });
        },
      ).catch(function reportFailure() {
        if (!cancelled) setFailure({ key, message: messages["This file could not be read."] });
      });
      return function cancel() {
        cancelled = true;
      };
    },
    [file, locale, messages, pageOptions],
  );

  function selectFiles(files: readonly File[]) {
    const [selected] = files;
    if (selected) setFile(selected);
  }

  async function print() {
    if (!current || isPrinting) return;
    setIsPrinting(true);
    try {
      const { printHtmlDocument } = await import("../documents-shared/print-html");
      await printHtmlDocument(current.html);
    } catch {
      setFailure({ key: conversionKey, message: messages["This file could not be read."] });
    } finally {
      setIsPrinting(false);
    }
  }

  if (!file) {
    return (
      <ToolFilePicker
        accept={acceptedTypes}
        icon={<DocIcon />}
        labels={{
          choose: messages["Choose a Document"],
          description: messages["Choose a DOCX or PPTX file, or drop it anywhere on this screen."],
          drop: messages["Drop the file to open it"],
          note: messages["Your files stay on this device."],
          title: messages["Open a Word Document or Presentation"],
        }}
        onFiles={selectFiles}
      />
    );
  }

  const details = [
    formatBytes(file.size),
    current?.kind === "pptx"
      ? current.count === 1
        ? messages["1 slide"]
        : formatMessage(messages["{count} slides"], { count: current.count })
      : !current && !error
        ? messages["Converting…"]
        : "",
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className="flex flex-col gap-6 pb-24">
      <IosListSection className="px-0">
        <li className="flex min-h-16 items-center gap-3 px-4 py-2.5">
          <span
            aria-hidden="true"
            className="flex size-9 shrink-0 items-center justify-center rounded-ios-md bg-ios-tint text-white [&_svg]:size-5"
          >
            <DocIcon />
          </span>
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <Text
              as="span"
              numberOfLines={1}
              title={file.name}
              className="text-ios-body text-ios-label"
            >
              {file.name}
            </Text>
            <Text
              as="span"
              aria-live="polite"
              className="text-ios-footnote text-ios-secondary-label tabular-nums"
            >
              {details}
            </Text>
          </span>
          <ToolFileButton
            accept={acceptedTypes}
            label={messages["Choose Another"]}
            onFiles={selectFiles}
          />
        </li>
      </IosListSection>
      <IosFileDropZone label={messages["Drop the file to open it"]} onFiles={selectFiles} />
      {error ? (
        <Text role="alert" className="px-5 text-ios-footnote text-ios-red">
          {error}
        </Text>
      ) : null}
      {kind === "docx" ? (
        <IosListSection
          className="px-0"
          header={messages.Options}
          footer={
            messages[
              "Headings, lists, tables, and images carry over. Complex layouts, text boxes, headers, and footers are simplified."
            ]
          }
        >
          <ToolSelectRow<PrintPaper>
            label={messages["Page size"]}
            value={paper}
            options={printPapers.map(function createOption(name) {
              return {
                value: name,
                label:
                  name === "Letter" ? messages.Letter : name === "Legal" ? messages.Legal : name,
              };
            })}
            onChange={setPaper}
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
            }}
          />
          <ToolNumberRow
            label={messages.Margins}
            unit="mm"
            min={0}
            max={80}
            value={margin}
            onChange={setMargin}
          />
        </IosListSection>
      ) : null}
      {kind === "pptx" ? (
        <Text className="px-5 text-ios-footnote text-ios-secondary-label">
          {
            messages[
              "Text boxes, pictures, tables, and simple shapes carry over with their positions. Charts, SmartArt, effects, and animations are left out, and complex layouts are approximated."
            ]
          }
        </Text>
      ) : null}
      {current ? (
        <section className="flex flex-col gap-2">
          <Text
            as="h2"
            className="px-5 text-ios-subheadline font-semibold text-ios-secondary-label"
          >
            {messages.Preview}
          </Text>
          <HtmlPreviewFrame html={current.html} title={messages.Preview} />
          <Text className="px-5 text-ios-footnote text-ios-secondary-label">
            {current.kind === "docx" && current.count > 0
              ? `${messages["Some formatting could not be converted and was simplified."]} `
              : ""}
            {
              messages[
                "Your browser's print dialog opens next. Choose “Save as PDF” as the destination to get a PDF whose text is selectable in any language."
              ]
            }
          </Text>
        </section>
      ) : null}
      <IosFloatingActionBar>
        <button
          type="button"
          disabled={!current || isPrinting}
          className={cn(iosFilledButtonClassName, "pointer-events-auto w-full max-w-sm")}
          onClick={function startPrinting() {
            void print();
          }}
        >
          {isPrinting ? messages["Processing…"] : messages["Print to PDF"]}
        </button>
      </IosFloatingActionBar>
    </div>
  );
}
