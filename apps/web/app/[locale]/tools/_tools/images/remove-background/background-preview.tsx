"use client";

import { useEffect, useRef } from "react";

import type { SourceImage } from "../editing-kit/use-source-image";
import type { RemoveBackgroundSettings } from "./background-removal";

import { ToolPreviewSurface } from "../../../../../../components/tools/tool-preview-surface";
import { useDebouncedValue } from "../../../../../../lib/tools/use-debounced-value";
import { getContext2d } from "../editing-kit/canvas";
import { toLocalPoint } from "../editing-kit/geometry";
import { toHexColor } from "../editing-kit/pixel-ops";
import { renderBackgroundRemoval } from "./render-background-removal";

interface BackgroundPreviewProps {
  isPicking: boolean;
  label: string;
  pickLabel: string;
  onPick: (color: string) => void;
  settings: RemoveBackgroundSettings;
  source: SourceImage;
  trim: boolean;
}

/**
 * The cut-out on a checkerboard. While picking a color it shows the original image, and a tap
 * samples the color under it.
 */
export function BackgroundPreview({
  isPicking,
  label,
  onPick,
  pickLabel,
  settings,
  source,
  trim,
}: BackgroundPreviewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const settledSettings = useDebouncedValue(settings, 80);

  useEffect(
    function renderPreview() {
      const canvas = canvasRef.current;
      if (!canvas) return;
      if (isPicking) {
        canvas.width = source.preview.width;
        canvas.height = source.preview.height;
        getContext2d(canvas).drawImage(source.preview, 0, 0);
        return;
      }
      const controller = new AbortController();
      void renderBackgroundRemoval(
        source.preview,
        source.bitmap,
        settledSettings,
        source.previewScale,
        trim,
        controller.signal,
      )
        .then(function paintPreview(result) {
          if (controller.signal.aborted) return undefined;
          canvas.width = result.width;
          canvas.height = result.height;
          getContext2d(canvas).drawImage(result, 0, 0);
          return undefined;
        })
        .catch(function keepPreviousPreview() {
          return undefined;
        });
      return function cancelPreview() {
        controller.abort();
      };
    },
    [isPicking, settledSettings, source, trim],
  );

  return (
    <ToolPreviewSurface className="min-h-64">
      <div className="relative max-w-full">
        <canvas
          ref={canvasRef}
          role="img"
          aria-label={label}
          className="block h-auto max-h-[60vh] w-auto max-w-full"
        />
        {isPicking ? (
          <button
            type="button"
            aria-label={pickLabel}
            className="absolute inset-0 cursor-crosshair outline-none focus-visible:ring-2 focus-visible:ring-ios-tint"
            onClick={function pickColor(event) {
              const bounds = event.currentTarget.getBoundingClientRect();
              const point = toLocalPoint(
                { x: event.clientX, y: event.clientY },
                bounds,
                source.preview,
              );
              const x = Math.min(source.preview.width - 1, Math.max(0, Math.floor(point.x)));
              const y = Math.min(source.preview.height - 1, Math.max(0, Math.floor(point.y)));
              const [red = 0, green = 0, blue = 0] = getContext2d(source.preview).getImageData(
                x,
                y,
                1,
                1,
              ).data;
              onPick(toHexColor({ red, green, blue }));
            }}
          />
        ) : null}
      </div>
    </ToolPreviewSurface>
  );
}
