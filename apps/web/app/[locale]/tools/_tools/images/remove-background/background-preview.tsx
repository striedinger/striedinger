"use client";
import type * as React from "react";

import { useEffect, useRef } from "react";

import type { SourceImage } from "../editing-kit/use-source-image";
import type { RemoveBackgroundSettings } from "./background-removal";

import { ToolPreviewSurface } from "../../../../../../components/tools/tool-preview-surface";
import { consumeResult } from "../../../../../../lib/consume-result";
import { useDebouncedValue } from "../../../../../../lib/tools/use-debounced-value";
import { getContext2d } from "../editing-kit/canvas";
import { toLocalPoint } from "../editing-kit/geometry";
import { toHexColor } from "../editing-kit/pixel-ops";
import { renderBackgroundRemoval } from "./render-background-removal";

interface BackgroundPreviewProps {
  readonly isPicking: boolean;
  readonly label: string;
  readonly pickLabel: string;
  readonly onPick: (color: string) => void;
  readonly settings: RemoveBackgroundSettings;
  readonly source: SourceImage;
  readonly trim: boolean;
}

export function BackgroundPreview<Props extends BackgroundPreviewProps>({
  isPicking,
  label,
  onPick,
  pickLabel,
  settings,
  source,
  trim,
}: Readonly<Props>): React.JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const settledSettings = useDebouncedValue(settings, 80);

  useEffect(
    function renderPreview(): (() => void) | undefined {
      const canvas = canvasRef.current;
      if (!canvas) return undefined;
      if (isPicking) {
        canvas.width = source.preview.width;
        canvas.height = source.preview.height;
        getContext2d(canvas).drawImage(source.preview, 0, 0);
        return undefined;
      }
      const controller = new AbortController();
      void consumeResult(
        renderBackgroundRemoval(
          source.preview,
          source.bitmap,
          settledSettings,
          source.previewScale,
          trim,
          controller.signal,
        ),
        function paintPreview<ResultType extends HTMLCanvasElement>(result: Readonly<ResultType>) {
          if (controller.signal.aborted) return;
          canvas.width = result.width;
          canvas.height = result.height;
          getContext2d(canvas).drawImage(result, 0, 0);
        },
      ).catch(function keepPreviousPreview() {});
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

          aria-label={label}
          className="block h-auto max-h-[60vh] w-auto max-w-full"
        >
          {label}
        </canvas>
        {isPicking ? (
          <button
            type="button"
            aria-label={pickLabel}
            className="absolute inset-0 cursor-crosshair outline-none focus-visible:ring-2 focus-visible:ring-ios-tint"
            onClick={function pickColor<EventType extends React.MouseEvent<HTMLButtonElement>>(
              event: Readonly<EventType>,
            ) {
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
