"use client";
import type * as React from "react";

import { PaletteIcon } from "@workspace/icons/palette-icon";
import { Text } from "@workspace/ui/components/text";
import { useEffect, useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { ColorExtractorMessageKey } from "./color-extractor-messages";
import type { PaletteRequest } from "./color-extractor-worker";

import { IosFileDropZone } from "../../../../../../components/ios/ios-file-drop-zone";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolFileButton } from "../../../../../../components/tools/tool-file-button";
import { ToolFilePicker } from "../../../../../../components/tools/tool-file-picker";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { consumeResult } from "../../../../../../lib/consume-result";
import { loadImageBitmap } from "../../../../../../lib/tools/images";
import { useDebouncedValue } from "../../../../../../lib/tools/use-debounced-value";
import { createDrawingCanvas, getDrawingContext } from "../generators-shared/drawing-canvas";
import { fitWithin } from "../generators-shared/fit-size";
import { isAbortError, runWorkerTask } from "../generators-shared/run-worker-task";
import { paletteMethods, type PaletteColor, type PaletteMethod } from "./extract-palette";
import { ImageEyedropper } from "./image-eyedropper";
import { PaletteExport } from "./palette-export";
import { PaletteSwatchList } from "./palette-swatch-list";

interface ColorExtractorProps {
  readonly locale: string;
  readonly messages: ToolMessages<ColorExtractorMessageKey>;
}

const sampleSize = 192;

function createPaletteWorker() {
  return new Worker(new URL("./color-extractor-worker.ts", import.meta.url), { type: "module" });
}

const methodLabelKeys = {
  kmeans: "K-means",
  "median-cut": "Median cut",
} as const satisfies Record<PaletteMethod, ColorExtractorMessageKey>;

export function ColorExtractor({ locale, messages }: ColorExtractorProps): React.JSX.Element {
  const [bitmap, setBitmap] = useState<ImageBitmap>();
  const [sample, setSample] = useState<ImageData>();
  const [colorCount, setColorCount] = useState(6);
  const [method, setMethod] = useState<PaletteMethod>("kmeans");
  const [palette, setPalette] = useState<readonly PaletteColor[]>([]);
  const [error, setError] = useState("");
  const debouncedCount = useDebouncedValue(colorCount, 150);

  useEffect(
    function computePalette(): (() => void) | undefined {
      if (!sample) return undefined;
      const controller = new AbortController();
      const pixels = sample.data.slice();
      void consumeResult(
        runWorkerTask<PaletteColor[]>(
          createPaletteWorker,
          { colorCount: debouncedCount, method, pixels } satisfies PaletteRequest,
          { signal: controller.signal, transfer: [pixels.buffer] },
        ),
        function storePalette<Item extends PaletteColor>(result: readonly Readonly<Item>[]) {
          setPalette(result);
        },
      ).catch(function reportError(taskError: unknown) {
        if (!isAbortError(taskError)) setError(messages["Something went wrong. Try again."]);
      });
      return function cancelPalette() {
        controller.abort();
      };
    },
    [sample, debouncedCount, method, messages],
  );

  async function openFile(file: File) {
    try {
      const nextBitmap = await loadImageBitmap(file);
      const size = fitWithin(nextBitmap.width, nextBitmap.height, sampleSize, sampleSize);
      const canvas = createDrawingCanvas(size.width, size.height);
      const context = getDrawingContext(canvas, { willReadFrequently: true });
      context.drawImage(nextBitmap, 0, 0, size.width, size.height);
      setError("");
      setPalette([]);
      bitmap?.close();
      setBitmap(nextBitmap);
      setSample(context.getImageData(0, 0, size.width, size.height));
    } catch {
      setError(messages["This file could not be read."]);
    }
  }

  function openFirstFile(files: readonly File[]) {
    const [file] = files;
    if (file) void openFile(file);
  }

  if (!bitmap) {
    return (
      <>
        <ToolFilePicker
          accept="image/*"
          icon={<PaletteIcon />}
          labels={{
            choose: messages["Choose Image"],
            description:
              messages[
                "Find the dominant colors of a photo, pick any pixel, and export the palette as CSS, Tailwind, JSON, or PNG."
              ],
            drop: messages["Drop files to add them"],
            note: messages["Your files stay on this device."],
            title: messages["Extract a color palette"],
          }}
          onFiles={openFirstFile}
        />
        {error ? (
          <Text role="alert" className="px-5 text-ios-footnote text-ios-red">
            {error}
          </Text>
        ) : null}
      </>
    );
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
      <div className="flex flex-col gap-6">
        <ImageEyedropper bitmap={bitmap} messages={messages} />
        <div className="flex justify-center">
          <ToolFileButton
            accept="image/*"
            label={messages["Choose Another"]}
            onFiles={openFirstFile}
          />
        </div>
      </div>
      <div className="flex flex-col gap-6">
        {error ? (
          <Text role="alert" className="px-5 text-ios-footnote text-ios-red">
            {error}
          </Text>
        ) : null}
        <IosListSection className="px-0">
          <ToolSliderRow
            label={messages.Colors}
            min={3}
            max={16}
            value={colorCount}
            onChange={setColorCount}
          />
          <ToolSelectRow
            label={messages.Method}
            value={method}
            options={paletteMethods.map(function createOption(value) {
              return { value, label: messages[methodLabelKeys[value]] };
            })}
            onChange={setMethod}
          />
        </IosListSection>
        <PaletteSwatchList locale={locale} messages={messages} palette={palette} />
        <PaletteExport messages={messages} palette={palette} />
      </div>
      <IosFileDropZone label={messages["Drop files to add them"]} onFiles={openFirstFile} />
    </div>
  );
}
