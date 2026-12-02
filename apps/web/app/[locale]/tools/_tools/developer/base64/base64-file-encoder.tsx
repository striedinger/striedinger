"use client";

import { FileUpIcon } from "@workspace/icons/file-up-icon";
import { Text } from "@workspace/ui/components/text";
import { useEffect, useRef, useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { Base64MessageKey } from "./base64-messages";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosValueRow } from "../../../../../../components/ios/ios-value-row";
import { ToolFileButton } from "../../../../../../components/tools/tool-file-button";
import { ToolFilePicker } from "../../../../../../components/tools/tool-file-picker";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolPreviewSurface } from "../../../../../../components/tools/tool-preview-surface";
import { downloadBlob } from "../../../../../../lib/download-blob";
import { formatBytes } from "../../../../../../lib/format-bytes";
import { Base64SnippetRow } from "./base64-snippet-row";
import { encodeFileBase64 } from "./encode-file-base64";

interface Base64FileEncoderProps {
  messages: ToolMessages<Base64MessageKey>;
}

interface ChosenFile {
  file: File;
  previewUrl: string | null;
}

type EncodingState =
  | { status: "encoding"; progress: number }
  | { status: "done"; base64: string }
  | { status: "failed" };

/** Encodes a chosen file as Base64, a data URL, and CSS and HTML snippets. */
export function Base64FileEncoder({ messages }: Base64FileEncoderProps) {
  const [chosen, setChosen] = useState<ChosenFile | null>(null);
  const [state, setState] = useState<EncodingState>({ status: "encoding", progress: 0 });
  const previewUrlRef = useRef<string | null>(null);

  useEffect(function revokePreviewOnUnmount() {
    return function revokePreview() {
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    };
  }, []);

  useEffect(
    function encodeChosenFile() {
      if (!chosen) return;
      const controller = new AbortController();
      encodeFileBase64(
        chosen.file,
        { padding: true, urlSafe: false },
        function reportProgress(progress) {
          if (!controller.signal.aborted) setState({ status: "encoding", progress });
        },
        controller.signal,
      )
        .then(function showResult(base64) {
          setState({ status: "done", base64 });
          return undefined;
        })
        .catch(function showFailure() {
          if (!controller.signal.aborted) setState({ status: "failed" });
        });
      return function cancelEncoding() {
        controller.abort();
      };
    },
    [chosen],
  );

  function chooseFile(files: File[]) {
    const [file] = files;
    if (!file) return;
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    const previewUrl = file.type.startsWith("image/") ? URL.createObjectURL(file) : null;
    previewUrlRef.current = previewUrl;
    setState({ status: "encoding", progress: 0 });
    setChosen({ file, previewUrl });
  }

  if (!chosen) {
    return (
      <ToolFilePicker
        accept="*/*"
        icon={<FileUpIcon />}
        labels={{
          choose: messages["Choose a File"],
          title: messages["Encode Any File"],
          description:
            messages["Get its Base64, a data URL, and ready-to-paste CSS and HTML snippets."],
          drop: messages["Drop files to add them"],
          note: messages["Your files stay on this device."],
        }}
        onFiles={chooseFile}
      />
    );
  }

  const mimeType = chosen.file.type || "application/octet-stream";
  const base64 = state.status === "done" ? state.base64 : "";
  const dataUrl = base64 ? `data:${mimeType};base64,${base64}` : "";

  return (
    <>
      {chosen.previewUrl ? (
        <ToolPreviewSurface className="h-56">
          {/* oxlint-disable-next-line nextjs/no-img-element -- Previews a local object URL, which next/image cannot optimize. */}
          <img
            src={chosen.previewUrl}
            alt={chosen.file.name}
            className="max-h-full max-w-full object-contain"
          />
        </ToolPreviewSurface>
      ) : null}
      <IosListSection className="px-0">
        <IosValueRow label={messages.File} value={chosen.file.name} />
        <IosValueRow label={messages.Type} value={mimeType} />
        <IosValueRow label={messages.Size} value={formatBytes(chosen.file.size)} />
        <li className="flex min-h-11 items-center justify-end px-4 py-2">
          <ToolFileButton accept="*/*" label={messages["Choose Another"]} onFiles={chooseFile} />
        </li>
      </IosListSection>
      <div aria-live="polite">
        {state.status === "encoding" ? (
          <Text className="px-5 text-ios-footnote text-ios-secondary-label">
            {formatMessage(messages["Encoding… {percent}%"], {
              percent: Math.round(state.progress * 100),
            })}
          </Text>
        ) : null}
        {state.status === "failed" ? (
          <Text role="alert" className="px-5 text-ios-footnote text-ios-red">
            {messages["This file could not be read."]}
          </Text>
        ) : null}
      </div>
      {base64 ? (
        <IosListSection
          className="px-0"
          header={messages.Output}
          footer={
            base64.length > 180
              ? formatMessage(
                  messages[
                    "Showing the first {count} characters. Copy or download to get all of it."
                  ],
                  { count: 180 },
                )
              : undefined
          }
        >
          <Base64SnippetRow
            label={messages.Base64}
            value={base64}
            copyLabel={messages.Copy}
            copiedLabel={messages.Copied}
          />
          <Base64SnippetRow
            label={messages["Data URL"]}
            value={dataUrl}
            copyLabel={messages.Copy}
            copiedLabel={messages.Copied}
          />
          <Base64SnippetRow
            label={messages["CSS background"]}
            value={`background-image: url("${dataUrl}");`}
            copyLabel={messages.Copy}
            copiedLabel={messages.Copied}
          />
          {mimeType.startsWith("image/") ? (
            <Base64SnippetRow
              label={messages["HTML image"]}
              value={`<img src="${dataUrl}" alt="">`}
              copyLabel={messages.Copy}
              copiedLabel={messages.Copied}
            />
          ) : null}
          <li className="flex min-h-11 items-center justify-end px-4 py-2">
            <button
              type="button"
              className={iosChipButtonClassName}
              onClick={function downloadBase64() {
                downloadBlob(
                  new Blob([base64], { type: "text/plain" }),
                  `${chosen.file.name}.base64.txt`,
                );
              }}
            >
              {messages["Download as Text"]}
            </button>
          </li>
        </IosListSection>
      ) : null}
    </>
  );
}
