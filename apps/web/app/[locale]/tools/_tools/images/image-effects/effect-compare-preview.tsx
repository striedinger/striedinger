"use client";

import { Text } from "@workspace/ui/components/text";
import { useEffect, useRef, useState } from "react";

import type { EffectValues, ImageEffectId } from "../editing-kit/image-effect-catalog";
import type { SourceImage } from "../editing-kit/use-source-image";

import { ToolPreviewSurface } from "../../../../../../components/tools/tool-preview-surface";
import { useDebouncedValue } from "../../../../../../lib/tools/use-debounced-value";
import { getContext2d, paintImageData } from "../editing-kit/canvas";
import { pixelStepsClient } from "../editing-kit/pixel-steps-client";

interface EffectComparePreviewProps {
  effect: ImageEffectId;
  labels: { after: string; before: string; compare: string; preview: string };
  source: SourceImage;
  values: EffectValues;
}

/** The image with its effect, and the original revealed from the left by a compare slider. */
export function EffectComparePreview({
  effect,
  labels,
  source,
  values,
}: EffectComparePreviewProps) {
  const afterCanvasRef = useRef<HTMLCanvasElement>(null);
  const beforeCanvasRef = useRef<HTMLCanvasElement>(null);
  const [split, setSplit] = useState(50);
  const settledValues = useDebouncedValue(values, 60);

  useEffect(
    function paintOriginal() {
      const canvas = beforeCanvasRef.current;
      if (!canvas) return;
      canvas.width = source.preview.width;
      canvas.height = source.preview.height;
      getContext2d(canvas).drawImage(source.preview, 0, 0);
    },
    [source],
  );

  useEffect(
    function renderEffect() {
      const canvas = afterCanvasRef.current;
      if (!canvas) return;
      const controller = new AbortController();
      const pixels = getContext2d(source.preview).getImageData(
        0,
        0,
        source.preview.width,
        source.preview.height,
      );
      void pixelStepsClient
        .process(
          pixels,
          {
            steps: [{ kind: "effect", effect, values: settledValues }],
            scale: source.previewScale,
          },
          controller.signal,
        )
        .then(function paintEffect(image) {
          if (!controller.signal.aborted) paintImageData(canvas, image);
          return undefined;
        })
        .catch(function keepPreviousPreview() {
          return undefined;
        });
      return function cancelEffect() {
        controller.abort();
      };
    },
    [effect, settledValues, source],
  );

  return (
    <div className="flex flex-col gap-2">
      <ToolPreviewSurface className="min-h-64">
        <div className="relative max-w-full">
          <canvas
            ref={afterCanvasRef}
            role="img"
            aria-label={labels.preview}
            width={source.preview.width}
            height={source.preview.height}
            className="block h-auto max-h-[65vh] w-auto max-w-full"
          />
          <canvas
            ref={beforeCanvasRef}
            aria-hidden="true"
            className="absolute inset-0 size-full"
            style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }}
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-white shadow-ios-raised"
            style={{ left: `${split}%` }}
          />
          <Text
            as="span"
            aria-hidden="true"
            className="absolute top-2 left-2 rounded-full bg-black/55 px-2 py-0.5 text-ios-caption1 font-semibold text-white"
          >
            {labels.before}
          </Text>
          <Text
            as="span"
            aria-hidden="true"
            className="absolute top-2 right-2 rounded-full bg-black/55 px-2 py-0.5 text-ios-caption1 font-semibold text-white"
          >
            {labels.after}
          </Text>
        </div>
      </ToolPreviewSurface>
      <input
        type="range"
        min={0}
        max={100}
        value={split}
        aria-label={labels.compare}
        className="h-7 w-full cursor-pointer accent-ios-tint"
        onChange={function changeSplit(event) {
          setSplit(event.currentTarget.valueAsNumber);
        }}
      />
    </div>
  );
}
