"use client";
import type * as React from "react";

import { DownloadIcon } from "@workspace/icons/download-icon";
import { Text } from "@workspace/ui/components/text";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { BarcodeFormat } from "./barcode-encoders";
import type { BarcodeGeneratorMessageKey } from "./barcode-generator-messages";
import type { BarcodeStyle } from "./barcode-svg";

import { iosFilledButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolTextPane } from "../../../../../../components/tools/tool-text-pane";
import { processBatch } from "../../../../../../lib/batch";
import { downloadBlob } from "../../../../../../lib/download-blob";
import { createZip } from "../../../../../../lib/tools/create-zip";
import { svgToPngBlob } from "../shared/svg-to-png";
import { encodeBarcode } from "./barcode-encoders";
import { getBarcodeErrorKey } from "./barcode-labels";
import { renderBarcodeSvg } from "./barcode-svg";

interface BarcodeBatchProps {
  readonly code39CheckDigit: boolean;
  readonly format: BarcodeFormat;
  readonly messages: ToolMessages<BarcodeGeneratorMessageKey>;
  readonly pngScale: number;
  readonly style: BarcodeStyle;
}

type BatchFileType = "svg" | "png";

const maximumBatchSize = 500;

function toFileName(value: string, index: number) {
  const safe = value.replaceAll(/[^\w.-]+/gu, "_").slice(0, 60);
  return `${String(index + 1).padStart(3, "0")}-${safe || "barcode"}`;
}

export function BarcodeBatch({
  code39CheckDigit,
  format,
  messages,
  pngScale,
  style,
}: BarcodeBatchProps): React.JSX.Element {
  const [text, setText] = useState("");
  const [fileType, setFileType] = useState<BatchFileType>("svg");
  const [isWorking, setIsWorking] = useState(false);
  const [failed, setFailed] = useState(false);
  const values = text
    .split("\n")
    .map(function trimLine(line) {
      return line.trim();
    })
    .filter(Boolean)
    .slice(0, maximumBatchSize);
  const results = values.map(function encodeValue(value) {
    return { value, result: encodeBarcode(format, value, { code39CheckDigit }) };
  });
  const invalid = results.filter(function isInvalid(entry: {
    readonly result: { readonly ok: boolean };
  }) {
    return !entry.result.ok;
  });
  const validCount = results.length - invalid.length;
  const firstInvalid = invalid[0];

  async function downloadZip() {
    setIsWorking(true);
    setFailed(false);
    try {
      const entries = [];
      for await (const [index, entry] of processBatch(results.entries())) {
        if (!entry.result.ok) continue;
        const rendered = renderBarcodeSvg(entry.result.barcode, style);
        const baseName = toFileName(entry.value, index);
        entries.push(
          fileType === "svg"
            ? {
                name: `${baseName}.svg`,
                data: new Blob([rendered.svg], { type: "image/svg+xml" }),
              }
            : {
                name: `${baseName}.png`,

                data: await svgToPngBlob(
                  rendered.svg,
                  rendered.width * pngScale,
                  rendered.height * pngScale,
                ),
              },
        );
      }
      downloadBlob(await createZip(entries), `barcodes-${format}.zip`);
    } catch {
      setFailed(true);
    } finally {
      setIsWorking(false);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <ToolTextPane
        heading={messages.Batch}
        placeholder={messages["One value per line"]}
        monospace
        size="sm"
        value={text}
        onChange={setText}
      />
      {results.length > 0 ? (
        <>
          <Text className="px-4 text-ios-footnote text-ios-secondary-label">
            {formatMessage(messages["{valid} ready, {invalid} with errors"], {
              valid: validCount,
              invalid: invalid.length,
            })}
          </Text>
          {firstInvalid && !firstInvalid.result.ok ? (
            <Text role="alert" className="px-4 text-ios-footnote text-ios-red">
              {`${firstInvalid.value}: ${messages[getBarcodeErrorKey(format, firstInvalid.result.error)]}`}
            </Text>
          ) : null}
          <IosSegmentedControl
            label={messages.Format}
            value={fileType}
            options={[
              { value: "svg", label: "SVG" },
              { value: "png", label: "PNG" },
            ]}
            onChange={setFileType}
          />
          <button
            type="button"
            className={iosFilledButtonClassName}
            disabled={validCount === 0 || isWorking}
            onClick={function startDownload() {
              void downloadZip();
            }}
          >
            <DownloadIcon aria-hidden="true" />
            {isWorking ? messages["Processing…"] : messages["Download ZIP"]}
          </button>
          {failed ? (
            <Text role="alert" className="px-4 text-ios-footnote text-ios-red">
              {messages["Something went wrong. Try again."]}
            </Text>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
