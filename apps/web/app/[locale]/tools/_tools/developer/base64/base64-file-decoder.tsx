"use client";

import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { Base64MessageKey } from "./base64-messages";

import { iosFilledButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosValueRow } from "../../../../../../components/ios/ios-value-row";
import { ToolPreviewSurface } from "../../../../../../components/tools/tool-preview-surface";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { ToolTextPane } from "../../../../../../components/tools/tool-text-pane";
import { downloadBlob } from "../../../../../../lib/download-blob";
import { formatBytes } from "../../../../../../lib/format-bytes";
import { useDebouncedValue } from "../../../../../../lib/tools/use-debounced-value";
import { decodeBase64, encodeBase64, parseDataUrl } from "./base64-codec";
import { describeBase64Error } from "./describe-base64-error";
import { detectFileType, getExtensionForMimeType, readAsText } from "./detect-file-type";

interface Base64FileDecoderProps {
  messages: ToolMessages<Base64MessageKey>;
}

const textPreviewLength = 2_000;

/** Turns Base64 or a data URL back into a file, detecting its type from its bytes. */
export function Base64FileDecoder({ messages }: Base64FileDecoderProps) {
  const [input, setInput] = useState("");
  const [fileName, setFileName] = useState("");
  const debouncedInput = useDebouncedValue(input, 200);
  const dataUrl = parseDataUrl(debouncedInput);
  const decoded = debouncedInput.trim() ? decodeBase64(dataUrl?.base64 ?? debouncedInput) : null;
  const bytes = decoded?.ok ? decoded.bytes : null;
  const detected = bytes ? detectFileType(bytes) : null;
  const mimeType = dataUrl?.mimeType ?? detected?.mimeType ?? "application/octet-stream";
  const extension = dataUrl
    ? getExtensionForMimeType(dataUrl.mimeType)
    : (detected?.extension ?? "bin");
  const isImage = mimeType.startsWith("image/");
  const textPreview =
    bytes &&
    !isImage &&
    (mimeType.startsWith("text/") || mimeType.endsWith("json") || mimeType.endsWith("xml"))
      ? readAsText(bytes.subarray(0, textPreviewLength * 4))
      : null;
  const imageSource =
    bytes && isImage
      ? `data:${mimeType};base64,${encodeBase64(bytes, { padding: true, urlSafe: false })}`
      : null;
  const downloadName = `${fileName.trim() || "decoded"}.${extension}`;

  return (
    <>
      <ToolTextPane
        heading={messages.Input}
        value={input}
        monospace
        invalid={decoded?.ok === false}
        placeholder={messages["Paste Base64 or a data URL"]}
        onChange={setInput}
        footer={
          decoded && !decoded.ok ? (
            <Text role="alert" className="text-ios-footnote text-ios-red">
              {describeBase64Error(decoded, messages)}
            </Text>
          ) : (
            <Text className="text-ios-footnote text-ios-secondary-label">
              {messages["Everything runs on this device. Nothing is uploaded."]}
            </Text>
          )
        }
      />
      {bytes ? (
        <>
          {imageSource ? (
            <ToolPreviewSurface className="h-56" aria-label={messages.Preview}>
              {/* oxlint-disable-next-line nextjs/no-img-element -- Previews decoded bytes as a data URL, which next/image cannot optimize. */}
              <img
                src={imageSource}
                alt={messages.Preview}
                className="max-h-full max-w-full object-contain"
              />
            </ToolPreviewSurface>
          ) : null}
          {textPreview === null ? null : (
            <ToolTextPane
              heading={messages.Preview}
              value={textPreview.slice(0, textPreviewLength)}
              monospace
              size="sm"
            />
          )}
          <IosListSection className="px-0">
            <IosValueRow label={messages["Detected type"]} value={mimeType} />
            <IosValueRow label={messages.Size} value={formatBytes(bytes.length)} />
            <ToolTextInputRow
              label={messages["File name"]}
              value={fileName}
              placeholder="decoded"
              onChange={setFileName}
            />
          </IosListSection>
          <button
            type="button"
            className={cn(iosFilledButtonClassName, "self-center")}
            onClick={function downloadDecodedFile() {
              downloadBlob(new Blob([bytes.slice()], { type: mimeType }), downloadName);
            }}
          >
            {messages.Download} {downloadName}
          </button>
        </>
      ) : (
        <Text className="px-5 text-ios-footnote text-ios-secondary-label">
          {messages["The decoded file appears here."]}
        </Text>
      )}
    </>
  );
}
