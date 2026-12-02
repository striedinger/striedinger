"use client";

import { DownloadIcon } from "@workspace/icons/download-icon";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { ColorExtractorMessageKey } from "./color-extractor-messages";
import type { PaletteColor } from "./extract-palette";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { ToolCopyButton } from "../../../../../../components/tools/tool-copy-button";
import { ToolTextPane } from "../../../../../../components/tools/tool-text-pane";
import { downloadBlob } from "../../../../../../lib/download-blob";
import { formatPalette, paletteExportFormats, type PaletteExportFormat } from "./format-palette";
import { renderPaletteStrip } from "./render-palette-strip";

interface PaletteExportProps {
  messages: ToolMessages<ColorExtractorMessageKey>;
  palette: readonly PaletteColor[];
}

const formatLabels: Readonly<Record<PaletteExportFormat, string>> = {
  css: "CSS",
  tailwind4: "Tailwind 4",
  tailwind3: "Tailwind 3",
  json: "JSON",
};

/** The palette as code to copy, plus a PNG strip to download. */
export function PaletteExport({ messages, palette }: PaletteExportProps) {
  const [format, setFormat] = useState<PaletteExportFormat>("css");
  const code = palette.length > 0 ? formatPalette(palette, format) : "";

  return (
    <div className="flex flex-col gap-3">
      <IosSegmentedControl
        label={messages["Export Format"]}
        value={format}
        options={paletteExportFormats.map(function createOption(value) {
          return { value, label: formatLabels[value] };
        })}
        onChange={setFormat}
      />
      <ToolTextPane
        heading={messages.Export}
        value={code}
        monospace
        size="sm"
        action={
          <span className="flex gap-2">
            <button
              type="button"
              disabled={palette.length === 0}
              className={`${iosChipButtonClassName} gap-1.5 [&_svg]:size-4`}
              onClick={function downloadStrip() {
                void renderPaletteStrip(palette).then(function saveStrip(blob) {
                  downloadBlob(blob, "palette.png");
                  return undefined;
                });
              }}
            >
              <DownloadIcon aria-hidden="true" />
              {messages["Download PNG"]}
            </button>
            <ToolCopyButton label={messages.Copy} copiedLabel={messages.Copied} value={code} />
          </span>
        }
      />
    </div>
  );
}
