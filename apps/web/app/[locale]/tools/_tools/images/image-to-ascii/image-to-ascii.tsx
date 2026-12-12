"use client";
import type * as React from "react";

import { PhotoIcon } from "@workspace/icons/photo-icon";
import { Text } from "@workspace/ui/components/text";
import { useId, useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { ImageToAsciiMessageKey } from "./image-to-ascii-messages";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosFileDropZone } from "../../../../../../components/ios/ios-file-drop-zone";
import { IosGroupedPane } from "../../../../../../components/ios/ios-grouped-pane";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { ToolColorRow } from "../../../../../../components/tools/tool-color-row";
import { ToolCopyButton } from "../../../../../../components/tools/tool-copy-button";
import { ToolFileButton } from "../../../../../../components/tools/tool-file-button";
import { ToolFilePicker } from "../../../../../../components/tools/tool-file-picker";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { downloadBlob } from "../../../../../../lib/download-blob";
import { getBaseName } from "../../../../../../lib/tools/file-names";
import { canvasToBlob } from "../../../../../../lib/tools/images";
import { CollectionNoticeText } from "../batch-shared/collection-notice-text";
import { useImageCollection } from "../batch-shared/use-image-collection";
import {
  asciiCharsets,
  convertToAscii,
  createColoredHtml,
  getAsciiGrid,
  type AsciiCharset,
} from "./ascii-art";
import { AsciiPreview } from "./ascii-preview";
import { renderAsciiImage, sampleImage } from "./render-ascii";

type AsciiOutput = "plain" | "colored";

const charsetLabelKeys = {
  standard: "Standard",
  detailed: "Detailed",
  blocks: "Blocks",
  braille: "Braille",
} as const satisfies Record<AsciiCharset, ImageToAsciiMessageKey>;

const outputLabelKeys = {
  plain: "Plain Text",
  colored: "Colored",
} as const satisfies Record<AsciiOutput, ImageToAsciiMessageKey>;

function formatSigned(value: number) {
  return value > 0 ? `+${value}` : String(value);
}

interface ImageToAsciiProps {
  readonly messages: ToolMessages<ImageToAsciiMessageKey>;
}

export function ImageToAscii({ messages }: ImageToAsciiProps): React.JSX.Element {
  const collection = useImageCollection({ bitmapMaxSide: 1600, maxFiles: 1 });
  const [columns, setColumns] = useState(100);
  const [charset, setCharset] = useState<AsciiCharset>("standard");
  const [invert, setInvert] = useState(false);
  const [dither, setDither] = useState(true);
  const [brightness, setBrightness] = useState(0);
  const [contrast, setContrast] = useState(0);
  const [output, setOutput] = useState<AsciiOutput>("plain");
  const [background, setBackground] = useState("#000000");
  const headingId = useId();
  const [image] = collection.images;
  const grid = image ? getAsciiGrid(image.width, image.height, columns, charset) : null;
  const art =
    image?.bitmap && grid
      ? convertToAscii(
          sampleImage(image.bitmap, grid.sampleWidth, grid.sampleHeight),
          grid.sampleWidth,
          grid.sampleHeight,
          { brightness, charset, columns, contrast, dither, invert },
        )
      : null;
  const baseName = image ? getBaseName(image.file.name) : "ascii-art";
  const previewFontSize = Math.max(3, Math.min(14, 1100 / (columns * 0.6)));

  function changeOutput(next: AsciiOutput) {
    setOutput(next);
    setInvert(next === "colored");
  }

  async function downloadPng() {
    if (!art) return;
    const canvas = renderAsciiImage(art, {
      background: output === "colored" ? background : "#ffffff",
      colored: output === "colored",
      fontSize: 16,
      foreground: "#000000",
    });
    downloadBlob(await canvasToBlob(canvas, "image/png"), `${baseName}-ascii.png`);
  }

  function replaceImage(files: readonly File[]) {
    void collection.add(files.slice(0, 1), true);
  }

  if (!image) {
    return (
      <>
        <ToolFilePicker
          accept="image/*"
          icon={<PhotoIcon />}
          labels={{
            choose: messages["Choose Image"],
            description:
              messages[
                "Turn a picture into text art with characters, shade blocks, or braille dots."
              ],
            drop: messages["Drop files to add them"],
            note: messages["Your files stay on this device."],
            title: collection.isLoading
              ? messages["Processing…"]
              : messages["Add an image to convert"],
          }}
          onFiles={replaceImage}
        />
        <CollectionNoticeText
          labels={{
            rejected: messages["Files that could not be read: {count}"],
            skipped: messages["Files over the limit of {max} that were skipped: {count}"],
          }}
          maxFiles={1}
          notice={collection.notice}
        />
      </>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between gap-3 px-1">
        <Text
          numberOfLines={1}
          className="px-4 text-ios-subheadline font-semibold text-ios-secondary-label"
        >
          {grid ? `${image.file.name} · ${grid.columns} × ${grid.rows}` : image.file.name}
        </Text>
        <ToolFileButton
          accept="image/*"
          label={messages["Choose Another"]}
          onFiles={replaceImage}
        />
      </div>
      <IosFileDropZone label={messages["Drop files to add them"]} onFiles={replaceImage} />
      <IosSegmentedControl
        label={messages.Output}
        value={output}
        options={(["plain", "colored"] as const).map(function createOption(value) {
          return { value, label: messages[outputLabelKeys[value]] };
        })}
        onChange={changeOutput}
      />
      <IosGroupedPane
        heading={messages.Result}
        headingId={headingId}
        action={
          output === "plain" ? (
            <ToolCopyButton
              label={messages.Copy}
              copiedLabel={messages.Copied}
              value={art?.text ?? ""}
            />
          ) : null
        }
      >
        {art && output === "colored" ? (
          <AsciiPreview art={art} background={background} label={messages.Preview} />
        ) : (
          <pre
            aria-labelledby={headingId}
            className="max-h-[70vh] overflow-auto rounded-ios-xl bg-ios-grouped-cell p-4 font-mono leading-none text-ios-label"
            style={{ fontSize: previewFontSize }}
          >
            {art?.text}
          </pre>
        )}
      </IosGroupedPane>
      <div className="flex flex-wrap gap-2 px-1">
        <button
          type="button"
          disabled={!art}
          className={iosChipButtonClassName}
          onClick={function downloadText() {
            if (art)
              downloadBlob(
                new Blob([`${art.text}\n`], { type: "text/plain;charset=utf-8" }),
                `${baseName}-ascii.txt`,
              );
          }}
        >
          {messages["Download Text"]}
        </button>
        <button
          type="button"
          disabled={!art}
          className={iosChipButtonClassName}
          onClick={function downloadHtml() {
            if (!art) return;
            const html = createColoredHtml(art, background, image.file.name);
            downloadBlob(
              new Blob([html], { type: "text/html;charset=utf-8" }),
              `${baseName}-ascii.html`,
            );
          }}
        >
          {messages["Download HTML"]}
        </button>
        <button
          type="button"
          disabled={!art}
          className={iosChipButtonClassName}
          onClick={function startPngDownload() {
            void downloadPng();
          }}
        >
          {messages["Download PNG"]}
        </button>
      </div>
      <IosListSection className="px-0" header={messages.Options}>
        <ToolSliderRow
          label={messages["Width in characters"]}
          min={20}
          max={300}
          step={2}
          value={columns}
          onChange={setColumns}
        />
        <ToolSelectRow
          label={messages.Characters}
          value={charset}
          options={asciiCharsets.map(function createOption(value) {
            return { value, label: messages[charsetLabelKeys[value]] };
          })}
          onChange={setCharset}
        />
        {charset === "braille" ? (
          <IosSwitchRow label={messages.Dither} checked={dither} onCheckedChange={setDither} />
        ) : null}
        <IosSwitchRow label={messages.Invert} checked={invert} onCheckedChange={setInvert} />
        <ToolSliderRow
          label={messages.Brightness}
          min={-100}
          max={100}
          value={brightness}
          formatValue={formatSigned}
          onChange={setBrightness}
        />
        <ToolSliderRow
          label={messages.Contrast}
          min={-100}
          max={100}
          value={contrast}
          formatValue={formatSigned}
          onChange={setContrast}
        />
        {output === "colored" ? (
          <ToolColorRow label={messages.Background} value={background} onChange={setBackground} />
        ) : null}
      </IosListSection>
      <Text className="px-5 text-ios-footnote text-ios-secondary-label">
        {
          messages[
            "Invert for light text on a dark background. Colored output keeps each character's color from the image."
          ]
        }
      </Text>
    </div>
  );
}
