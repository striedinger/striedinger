"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { useEffect, useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { DetectedType } from "./detect-file-type";
import type { FileInspectorMessageKey } from "./file-inspector-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosValueRow } from "../../../../../../components/ios/ios-value-row";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { getDateTimeFormat, getNumberFormat } from "../../../../../../lib/intl-cache";
import { categoryLabelKeys } from "../shared/category-label-keys";
import { getExtension } from "../shared/file-categories";
import { formatFileSize } from "../shared/format-file-size";
import { detectFileType, detectionHeadLength, findTypeMismatch } from "./detect-file-type";
import { estimateEntropy } from "./entropy";
import { toHexByte } from "./hex-format";

interface FileSummarySectionProps {
  readonly file: File;
  readonly locale: string;
  readonly messages: ToolMessages<FileInspectorMessageKey>;
}

interface FileAnalysis {
  readonly detected: DetectedType | null;
  readonly entropy: number;
  readonly firstBytes: string;
}

export function FileSummarySection({
  file,
  locale,
  messages,
}: FileSummarySectionProps): React.JSX.Element {
  const [analysis, setAnalysis] = useState<FileAnalysis | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(
    function analyzeFile() {
      let isCurrent = true;
      async function analyze() {
        const head = new Uint8Array(await file.slice(0, detectionHeadLength).arrayBuffer());
        const entropy = await estimateEntropy(file);
        if (!isCurrent) return;
        setAnalysis({
          detected: detectFileType(head),
          entropy,
          firstBytes: head.length > 0 ? Array.from(head.subarray(0, 16), toHexByte).join(" ") : "—",
        });
      }
      analyze().catch(function reportFailure() {
        if (isCurrent) setFailed(true);
      });
      return function cancelAnalysis() {
        isCurrent = false;
      };
    },
    [file],
  );

  const extension = getExtension(file.name);
  const detected = analysis?.detected ?? null;
  const mismatch = findTypeMismatch(file.name, file.type, detected);
  const detectedLabel = detected ? detected.name : messages["Unknown binary data"];
  const sizeInBytes = getNumberFormat(locale, {}).format(file.size);
  const warnings = [
    mismatch.extension
      ? formatMessage(
          messages[
            "The extension .{extension} does not match the content, which looks like {type}."
          ],
          { extension, type: detectedLabel },
        )
      : null,
    mismatch.mime
      ? formatMessage(
          messages["The browser expects {mime} from the name, but the content is {type}."],
          { mime: file.type, type: detectedLabel },
        )
      : null,
  ].filter(function isWarning(warning): warning is string {
    return warning !== null;
  });

  return (
    <IosListSection
      className="px-0"
      header={messages.Details}
      footer={
        failed ? (
          <span className="text-ios-red">{messages["This file could not be read."]}</span>
        ) : warnings.length > 0 ? (
          <output className="flex flex-col gap-1 text-ios-orange">
            {warnings.map(function renderWarning(warning) {
              return (
                <Text as="span" key={warning}>
                  {warning}
                </Text>
              );
            })}
          </output>
        ) : null
      }
    >
      <IosValueRow
        label={messages.Size}
        value={`${formatFileSize(file.size, locale)} (${sizeInBytes})`}
      />
      <IosValueRow
        label={messages["Detected Type"]}
        value={analysis ? detectedLabel : "…"}
        status={
          analysis
            ? mismatch.extension
              ? "warning"
              : detected
                ? "positive"
                : undefined
            : undefined
        }
      />
      <IosValueRow
        label={messages.Category}
        value={detected ? messages[categoryLabelKeys[detected.category]] : "—"}
      />
      <IosValueRow
        label={messages["Content MIME Type"]}
        monospaceValue
        value={detected?.mime ?? "application/octet-stream"}
      />
      <IosValueRow label={messages["Browser MIME Type"]} monospaceValue value={file.type || "—"} />
      <IosValueRow
        label={messages.Extension}
        monospaceValue
        value={extension ? `.${extension}` : "—"}
      />
      <IosValueRow
        label={messages["Last Modified"]}
        value={getDateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(
          file.lastModified,
        )}
      />
      <IosValueRow
        label={messages["First Bytes"]}
        monospaceValue
        value={analysis?.firstBytes ?? "…"}
      />
      <IosValueRow
        label={messages.Entropy}
        value={
          analysis
            ? `${formatMessage(messages["{value} bits per byte"], {
                value: getNumberFormat(locale, { maximumFractionDigits: 2 }).format(
                  analysis.entropy,
                ),
              })}${analysis.entropy > 7.5 ? ` · ${messages["Likely compressed or encrypted"]}` : ""}`
            : "…"
        }
      />
    </IosListSection>
  );
}
