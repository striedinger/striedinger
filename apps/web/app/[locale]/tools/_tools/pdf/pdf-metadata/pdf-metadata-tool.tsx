"use client";
import type * as React from "react";

import { DocIcon } from "@workspace/icons/doc-icon";
import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useEffect, useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { PdfMetadataMessageKey } from "./pdf-metadata-messages";

import { iosFilledButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosFloatingActionBar } from "../../../../../../components/ios/ios-floating-action-bar";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { ToolFilePicker } from "../../../../../../components/tools/tool-file-picker";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { ToolTextPane } from "../../../../../../components/tools/tool-text-pane";
import { localBytes } from "../../../../../../lib/array-buffers";
import { downloadBlob } from "../../../../../../lib/download-blob";
import { addFileNameSuffix } from "../../../../../../lib/tools/file-names";
import { hasText } from "../../../../../../lib/values";
import { PdfFileHeader } from "../shared/pdf-file-header";
import { getPdfOpenLabels, getPdfPickerLabels } from "../shared/pdf-open-messages";
import { PdfOpenStatus } from "../shared/pdf-open-status";
import { isPdfFile } from "../shared/read-pdf-bytes";
import { useUnlockedPdf } from "../shared/use-unlocked-pdf";
import {
  fromDateTimeLocalValue,
  readPdfMetadata,
  toDateTimeLocalValue,
  writePdfMetadata,
  type PdfInfoFields,
  type PdfMetadata,
} from "./pdf-metadata-document";

interface PdfMetadataToolProps {
  readonly messages: ToolMessages<PdfMetadataMessageKey>;
}

const textFields = [
  ["title", "Title"],
  ["author", "Author"],
  ["subject", "Subject"],
  ["keywords", "Keywords"],
  ["creator", "Creator"],
  ["producer", "Producer"],
] as const satisfies ReadonlyArray<readonly [keyof PdfInfoFields, PdfMetadataMessageKey]>;

export function PdfMetadataTool({ messages }: PdfMetadataToolProps): React.JSX.Element {
  const [file, setFile] = useState<File>();
  const { pdf, unlock } = useUnlockedPdf(file);
  const bytes = pdf.status === "ready" ? pdf.bytes : undefined;
  const [loaded, setLoaded] = useState<{
    readonly bytes: Readonly<Uint8Array>;
    readonly metadata?: PdfMetadata;
  }>();
  const [draft, setDraft] = useState<{
    readonly bytes: Readonly<Uint8Array>;
    readonly info: PdfInfoFields;
  }>();
  const [removeAll, setRemoveAll] = useState(false);
  const [removeXmp, setRemoveXmp] = useState(false);
  const [removeDocumentId, setRemoveDocumentId] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(
    function loadMetadata(): (() => void) | undefined {
      if (!bytes) return undefined;
      let cancelled = false;
      async function load(source: Readonly<Uint8Array>) {
        try {
          const metadata = await readPdfMetadata(source);
          if (!cancelled) setLoaded({ bytes: source, metadata });
        } catch {
          if (!cancelled) setLoaded({ bytes: source });
        }
      }
      void load(bytes);
      return function cancelLoad() {
        cancelled = true;
      };
    },
    [bytes],
  );

  const current = loaded && loaded.bytes === bytes ? loaded : undefined;
  const metadata = current?.metadata;
  const info = draft && draft.bytes === bytes ? draft.info : metadata?.info;

  function selectFiles(files: readonly File[]) {
    const pdfFile = files.find(function findIsPdfFile(entryValue) {
      return isPdfFile(entryValue);
    });
    if (!pdfFile) return;
    setFile(pdfFile);
    setDraft(undefined);
    setRemoveAll(false);
    setRemoveXmp(false);
    setRemoveDocumentId(false);
    setError("");
  }

  function updateInfo(changes: Partial<PdfInfoFields>) {
    if (!bytes || !info) return;
    setDraft({ bytes, info: { ...info, ...changes } });
  }

  function setFileFrom(nextFile: File) {
    selectFiles([nextFile]);
  }

  async function save() {
    if (!bytes || !info || !file) return;
    setIsSaving(true);
    setError("");
    try {
      const saved = await writePdfMetadata(bytes, {
        info,
        removeAll,
        removeDocumentId,
        removeXmp,
      });
      downloadBlob(
        new Blob([localBytes(saved)], { type: "application/pdf" }),
        addFileNameSuffix(file.name, removeAll ? "clean" : "metadata"),
      );
    } catch {
      setError(messages["Something went wrong. Try again."]);
    } finally {
      setIsSaving(false);
    }
  }

  if (!file) {
    return (
      <ToolFilePicker
        accept=".pdf,application/pdf"
        icon={<DocIcon />}
        labels={getPdfPickerLabels(messages)}
        onFiles={selectFiles}
      />
    );
  }

  return (
    <div className="flex flex-col gap-6 pb-24">
      <PdfFileHeader chooseLabel={messages["Choose Another"]} file={file} onFile={setFileFrom} />
      <PdfOpenStatus
        failed={current !== undefined && !metadata}
        labels={getPdfOpenLabels(messages)}
        pdf={pdf.status === "ready" && !current ? { status: "reading" } : pdf}
        onUnlock={unlock}
      />
      {metadata && info ? (
        <>
          <IosListSection
            className={cn("px-0", removeAll && "opacity-50")}
            header={messages["Document Information"]}
          >
            {textFields.map(function renderField([field, labelKey]) {
              return (
                <ToolTextInputRow
                  key={field}
                  label={messages[labelKey]}
                  value={info[field]}
                  onChange={function changeField(value) {
                    updateInfo({ [field]: value });
                  }}
                />
              );
            })}
            <ToolTextInputRow
              label={messages.Created}
              type="datetime-local"
              value={toDateTimeLocalValue(info.creationDate)}
              onChange={function changeCreated(value) {
                updateInfo({ creationDate: fromDateTimeLocalValue(value) });
              }}
            />
            <ToolTextInputRow
              label={messages.Modified}
              type="datetime-local"
              value={toDateTimeLocalValue(info.modificationDate)}
              onChange={function changeModified(value) {
                updateInfo({ modificationDate: fromDateTimeLocalValue(value) });
              }}
            />
          </IosListSection>
          {hasText(metadata.xmp) ? (
            <div className="flex flex-col gap-3">
              <ToolTextPane
                heading={messages["XMP Metadata"]}
                value={metadata.xmp}
                monospace
                size="sm"
              />
              <IosListSection className="px-0">
                <IosSwitchRow
                  label={messages["Remove XMP metadata"]}
                  checked={removeXmp || removeAll}
                  disabled={removeAll}
                  onCheckedChange={setRemoveXmp}
                />
              </IosListSection>
            </div>
          ) : (
            <IosListSection className="px-0" header={messages["XMP Metadata"]}>
              <Text as="li" className="px-4 py-3 text-ios-body text-ios-secondary-label">
                {messages["This PDF has no XMP metadata."]}
              </Text>
            </IosListSection>
          )}
          <IosListSection
            className="px-0"
            header={messages.Privacy}
            footer={
              messages[
                "Removes the document information, the XMP metadata, and, if chosen, the ID that links copies of a file."
              ]
            }
          >
            <IosSwitchRow
              label={messages["Remove all metadata"]}
              checked={removeAll}
              onCheckedChange={setRemoveAll}
            />
            <IosSwitchRow
              label={messages["Remove document ID"]}
              checked={removeDocumentId}
              disabled={!metadata.hasDocumentId}
              onCheckedChange={setRemoveDocumentId}
            />
          </IosListSection>
        </>
      ) : null}
      {error ? (
        <Text role="alert" className="px-5 text-ios-footnote text-ios-red">
          {error}
        </Text>
      ) : null}
      <IosFloatingActionBar>
        <button
          type="button"
          disabled={!metadata || isSaving}
          className={cn(iosFilledButtonClassName, "pointer-events-auto w-full max-w-sm")}
          onClick={function saveMetadata() {
            void save();
          }}
        >
          {isSaving ? messages["Processing…"] : messages["Save PDF"]}
        </button>
      </IosFloatingActionBar>
    </div>
  );
}
