"use client";

import { useEffect, useRef } from "react";

import type { Point } from "../editing-kit/geometry";
import type { SourceImage } from "../editing-kit/use-source-image";
import type { ImageTextState } from "./image-text-state";

import { ToolPreviewSurface } from "../../../../../../components/tools/tool-preview-surface";
import { getContext2d } from "../editing-kit/canvas";
import { TextLayerOverlay } from "../editing-kit/text-layer-overlay";
import { renderImageText } from "./render-image-text";

interface ImageTextPreviewProps {
  label: string;
  layerLabel: string;
  onMoveLayer: (id: string, center: Point) => void;
  onSelectLayer: (id: string | null) => void;
  selectedLayerId: string | null;
  source: SourceImage;
  state: ImageTextState;
}

/** The image with its text, redrawn on every change, and drag handles for free text. */
export function ImageTextPreview({
  label,
  layerLabel,
  onMoveLayer,
  onSelectLayer,
  selectedLayerId,
  source,
  state,
}: ImageTextPreviewProps) {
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
          role="img"
          aria-label={label}
          className="block h-auto max-h-[70vh] w-auto max-w-full"
        />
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
