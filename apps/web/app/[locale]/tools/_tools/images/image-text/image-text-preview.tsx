"use client";
import type * as React from "react";

import { useEffect, useRef } from "react";

import type { Point } from "../editing-kit/geometry";
import type { SourceImage } from "../editing-kit/use-source-image";
import type { ImageTextState } from "./image-text-state";

import { ToolPreviewSurface } from "../../../../../../components/tools/tool-preview-surface";
import { getContext2d } from "../editing-kit/canvas";
import { TextLayerOverlay } from "../editing-kit/text-layer-overlay";
import { renderImageText } from "./render-image-text";

interface ImageTextPreviewProps {
  readonly label: string;
  readonly layerLabel: string;
  readonly onMoveLayer: (id: string, center: Point) => void;
  readonly onSelectLayer: (id: string | null) => void;
  readonly selectedLayerId: string | null;
  readonly source: SourceImage;
  readonly state: ImageTextState;
}

export function ImageTextPreview<Props extends ImageTextPreviewProps>({
  label,
  layerLabel,
  onMoveLayer,
  onSelectLayer,
  selectedLayerId,
  source,
  state,
}: Readonly<Props>): React.JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(
    function renderPreview() {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rendered = renderImageText(source.preview, source.bitmap, state, source.previewScale);
      canvas.width = rendered.width;
      canvas.height = rendered.height;
      getContext2d(canvas).drawImage(rendered, 0, 0);
    },
    [source, state],
  );

  return (
    <ToolPreviewSurface className="min-h-64">
      <div className="relative max-w-full">
        <canvas
          ref={canvasRef}

          aria-label={label}
          className="block h-auto max-h-[70vh] w-auto max-w-full"
        >
          {label}
        </canvas>
        {state.mode === "free" ? (
          <TextLayerOverlay
            canvasSize={{ width: source.preview.width, height: source.preview.height }}
            layerLabel={layerLabel}
            layers={state.layers}
            selectedId={selectedLayerId}
            onMove={onMoveLayer}
            onSelect={onSelectLayer}
          />
        ) : null}
      </div>
    </ToolPreviewSurface>
  );
}
