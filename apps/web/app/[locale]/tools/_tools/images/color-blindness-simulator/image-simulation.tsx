"use client";
import type * as React from "react";

import { PhotoIcon } from "@workspace/icons/photo-icon";
import { Text } from "@workspace/ui/components/text";
import { useEffect, useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { ColorBlindnessMessageKey } from "./color-blindness-simulator-messages";
import type { ColorVisionRequest } from "./color-vision-worker";

import { IosFileDropZone } from "../../../../../../components/ios/ios-file-drop-zone";
import { ToolFileButton } from "../../../../../../components/tools/tool-file-button";
import { ToolFilePicker } from "../../../../../../components/tools/tool-file-picker";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { consumeResult } from "../../../../../../lib/consume-result";
import { downloadBlob } from "../../../../../../lib/download-blob";
import { getBaseName } from "../../../../../../lib/tools/file-names";
import { canvasToBlob, loadImageBitmap } from "../../../../../../lib/tools/images";
import { createDrawingCanvas, getDrawingContext } from "../generators-shared/drawing-canvas";
import { fitWithin } from "../generators-shared/fit-size";
import { isAbortError, runWorkerTask } from "../generators-shared/run-worker-task";
import { visionTypes, type VisionType } from "./simulate-color-vision";
import { SimulationTile } from "./simulation-tile";
import { visionTypeLabels } from "./vision-type-labels";

interface ImageSimulationProps {
  readonly messages: ToolMessages<ColorBlindnessMessageKey>;
  readonly severity: number;
}

interface LoadedImage {
  readonly bitmap: ImageBitmap;
  readonly name: string;
  readonly preview: ImageData;
}

const previewSize = 560;
const exportSize = 4096;

function createColorVisionWorker() {
  return new Worker(new URL("./color-vision-worker.ts", import.meta.url), { type: "module" });
}

function readPixels(bitmap: ImageBitmap, maxSize: number) {
  const size = fitWithin(bitmap.width, bitmap.height, maxSize, maxSize);
  const canvas = createDrawingCanvas(size.width, size.height);
  const context = getDrawingContext(canvas, { willReadFrequently: true });
  context.drawImage(bitmap, 0, 0, size.width, size.height);
  return context.getImageData(0, 0, size.width, size.height);
}

function simulate(
  pixels: Readonly<Uint8ClampedArray>,
  types: readonly VisionType[],
  severity: number,
  signal?: Readonly<AbortSignal>,
) {
  return runWorkerTask<Uint8ClampedArray[]>(
    createColorVisionWorker,
    { pixels, severity, types } satisfies ColorVisionRequest,
    signal ? { signal } : {},
  );
}

export function ImageSimulation({ messages, severity }: ImageSimulationProps): React.JSX.Element {
  const [image, setImage] = useState<LoadedImage>();
  const [simulations, setSimulations] = useState<readonly Uint8ClampedArray[]>([]);
  const [error, setError] = useState("");

  useEffect(
    function simulatePreview(): (() => void) | undefined {
      if (!image) return undefined;
      const controller = new AbortController();
      void consumeResult(
        simulate(image.preview.data, visionTypes, severity, controller.signal),
        function storeSimulations<Item extends Uint8ClampedArray>(
          results: readonly Readonly<Item>[],
        ) {
          setSimulations(results);
        },
      ).catch(function reportError(taskError: unknown) {
        if (!isAbortError(taskError)) setError(messages["Something went wrong. Try again."]);
      });
      return function cancelSimulation() {
        controller.abort();
      };
    },
    [image, severity, messages],
  );

  async function openFile(file: File) {
    try {
      const bitmap = await loadImageBitmap(file);
      image?.bitmap.close();
      setError("");
      setSimulations([]);
      setImage({ bitmap, name: getBaseName(file.name), preview: readPixels(bitmap, previewSize) });
    } catch {
      setError(messages["This file could not be read."]);
    }
  }

  function openFirstFile(files: readonly File[]) {
    const [file] = files;
    if (file) void openFile(file);
  }

  async function downloadSimulation(type: VisionType) {
    if (!image) return;
    const full = readPixels(image.bitmap, exportSize);
    const [pixels] = await simulate(full.data, [type], severity);
    if (!pixels) return;
    const canvas = createDrawingCanvas(full.width, full.height);
    getDrawingContext(canvas).putImageData(
      new ImageData(
        pixels.buffer instanceof ArrayBuffer
          ? new Uint8ClampedArray(pixels.buffer, pixels.byteOffset, pixels.length)
          : pixels.slice(),
        full.width,
        full.height,
      ),
      0,
      0,
    );
    downloadBlob(await canvasToBlob(canvas, "image/png"), `${image.name}-${type}.png`);
  }

  const errorMessage = error ? (
    <Text role="alert" className="px-5 text-ios-footnote text-ios-red">
      {error}
    </Text>
  ) : null;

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
                "See a photo, chart, or design the way people with each type of color vision deficiency see it."
              ],
            drop: messages["Drop files to add them"],
            note: messages["Your files stay on this device."],
            title: messages["Simulate color blindness"],
          }}
          onFiles={openFirstFile}
        />
        {errorMessage}
      </>
    );
  }

  const { width, height } = image.preview;

  return (
    <>
      {errorMessage}
      <ul className="m-0 grid list-none grid-cols-2 gap-3 p-0 lg:grid-cols-3" aria-live="polite">
        <SimulationTile
          name={messages.Original}
          description={messages["Typical Vision"]}
          pixels={image.preview.data}
          width={width}
          height={height}
        />
        {visionTypes.map(function renderType(type, index) {
          const labels = visionTypeLabels[type];
          const name = messages[labels.name];
          return (
            <SimulationTile
              key={type}
              name={name}
              description={messages[labels.description]}
              pixels={simulations[index]}
              width={width}
              height={height}
              downloadLabel={formatMessage(messages["Download {name}"], { name })}
              onDownload={function startDownload() {
                void downloadSimulation(type).catch(function reportError() {
                  setError(messages["Something went wrong. Try again."]);
                });
              }}
            />
          );
        })}
      </ul>
      <div className="flex justify-center">
        <ToolFileButton
          accept="image/*"
          label={messages["Choose Another"]}
          onFiles={openFirstFile}
        />
      </div>
      <IosFileDropZone label={messages["Drop files to add them"]} onFiles={openFirstFile} />
    </>
  );
}
