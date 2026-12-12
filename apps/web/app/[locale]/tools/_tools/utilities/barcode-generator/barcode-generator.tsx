"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { BarcodeGeneratorMessageKey } from "./barcode-generator-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { ToolColorRow } from "../../../../../../components/tools/tool-color-row";
import { ToolPreviewSurface } from "../../../../../../components/tools/tool-preview-surface";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { isScannableColorPair } from "../shared/color-contrast";
import { ImageExportActions } from "../shared/image-export-actions";
import { SvgPreview } from "../shared/svg-preview";
import { BarcodeBatch } from "./barcode-batch";
import { barcodeFormats, encodeBarcode, type BarcodeFormat } from "./barcode-encoders";
import { barcodeFormatNames, barcodeHintKeys, getBarcodeErrorKey } from "./barcode-labels";
import { renderBarcodeSvg, type BarcodeStyle } from "./barcode-svg";

interface BarcodeGeneratorProps {
  readonly messages: ToolMessages<BarcodeGeneratorMessageKey>;
}

const sampleValues = {
  code128: "Hello-128",
  code39: "CODE39",
  ean13: "400638133393",
  ean8: "9638507",
  upca: "03600029145",
  itf14: "1540014128876",
} as const satisfies Record<BarcodeFormat, string>;

function formatPixels(value: number) {
  return `${value} px`;
}

function formatScale(value: number) {
  return `${value}×`;
}

export function BarcodeGenerator({ messages }: BarcodeGeneratorProps): React.JSX.Element {
  const [format, setFormat] = useState<BarcodeFormat>("code128");
  const [value, setValue] = useState<string>(sampleValues.code128);
  const [code39CheckDigit, setCode39CheckDigit] = useState(false);
  const [style, setStyle] = useState<BarcodeStyle>({
    moduleWidth: 2,
    barHeight: 80,
    margin: 10,
    showText: true,
    foreground: "#000000",
    background: "#ffffff",
  });
  const [pngScale, setPngScale] = useState(2);
  const result = encodeBarcode(format, value, { code39CheckDigit });
  const rendered = result.ok ? renderBarcodeSvg(result.barcode, style) : undefined;

  function updateStyle(change: Partial<BarcodeStyle>) {
    setStyle({ ...style, ...change });
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2 lg:items-start lg:gap-5">
      <div className="flex min-w-0 flex-col gap-6">
        <IosListSection className="px-0" footer={messages[barcodeHintKeys[format]]}>
          <ToolSelectRow
            label={messages.Type}
            value={format}
            options={barcodeFormats.map(function createOption(option) {
              return { value: option, label: barcodeFormatNames[option] };
            })}
            onChange={function changeFormat(nextFormat) {
              setFormat(nextFormat);
              setValue(sampleValues[nextFormat]);
            }}
          />
          <ToolTextInputRow label={messages.Value} monospace value={value} onChange={setValue} />
          {format === "code39" ? (
            <IosSwitchRow
              label={messages["Add the check digit"]}
              checked={code39CheckDigit}
              onCheckedChange={setCode39CheckDigit}
            />
          ) : null}
        </IosListSection>
        <IosListSection className="px-0" header={messages.Style}>
          <ToolSliderRow
            label={messages["Bar width"]}
            min={1}
            max={6}
            value={style.moduleWidth}
            formatValue={formatPixels}
            onChange={function updateModuleWidth(moduleWidth) {
              updateStyle({ moduleWidth });
            }}
          />
          <ToolSliderRow
            label={messages["Bar height"]}
            min={20}
            max={300}
            step={5}
            value={style.barHeight}
            formatValue={formatPixels}
            onChange={function updateBarHeight(barHeight) {
              updateStyle({ barHeight });
            }}
          />
          <ToolSliderRow
            label={messages.Margin}
            min={0}
            max={20}
            value={style.margin}
            onChange={function updateMargin(margin) {
              updateStyle({ margin });
            }}
          />
          <IosSwitchRow
            label={messages["Show text"]}
            checked={style.showText}
            onCheckedChange={function updateShowText(showText) {
              updateStyle({ showText });
            }}
          />
          <ToolColorRow
            label={messages.Bars}
            value={style.foreground}
            onChange={function updateForeground(foreground) {
              updateStyle({ foreground });
            }}
          />
          <ToolColorRow
            label={messages.Background}
            value={style.background}
            onChange={function updateBackground(background) {
              updateStyle({ background });
            }}
          />
        </IosListSection>
      </div>
      <div className="flex min-w-0 flex-col gap-6">
        <ToolPreviewSurface className="min-h-48 p-4">
          {rendered ? (
            <SvgPreview
              svg={rendered.svg}
              label={`${messages.Barcode} ${barcodeFormatNames[format]}`}
              aspectRatio={rendered.width / rendered.height}
              className="w-full"
            />
          ) : (
            <Text role="alert" className="max-w-xs text-center text-ios-subheadline text-ios-red">
              {result.ok ? null : messages[getBarcodeErrorKey(format, result.error)]}
            </Text>
          )}
        </ToolPreviewSurface>
        {rendered && !isScannableColorPair(style.foreground, style.background) ? (
          <Text role="alert" className="px-5 text-ios-footnote text-ios-orange">
            {messages["Low contrast or light marks on a dark background may not scan."]}
          </Text>
        ) : null}
        {rendered ? (
          <>
            <IosListSection className="px-0" header={messages.Export}>
              <ToolSliderRow
                label={messages["PNG scale"]}
                min={1}
                max={8}
                value={pngScale}
                formatValue={formatScale}
                onChange={setPngScale}
              />
            </IosListSection>
            <ImageExportActions
              svg={rendered.svg}
              fileBaseName={`barcode-${format}`}
              pngWidth={rendered.width * pngScale}
              pngHeight={rendered.height * pngScale}
              labels={{
                downloadPng: messages["Download PNG"],
                downloadSvg: messages["Download SVG"],
                copyImage: messages["Copy Image"],
                imageCopied: messages["Image Copied"],
                cannotCopy: messages["This browser can’t copy images."],
              }}
            />
          </>
        ) : null}
        <BarcodeBatch
          format={format}
          code39CheckDigit={code39CheckDigit}
          style={style}
          pngScale={pngScale}
          messages={messages}
        />
      </div>
    </div>
  );
}
