"use client";

import { useEffect, useRef } from "react";

import type { SourceImage } from "../editing-kit/use-source-image";
import type { WatermarkSettings } from "./watermark-layout";

import { ToolPreviewSurface } from "../../../../../../components/tools/tool-preview-surface";
import { getContext2d } from "../editing-kit/canvas";
import { renderWatermark } from "./render-watermark";

interface WatermarkPreviewProps {
  label: string;
  settings: WatermarkSettings;
  source: SourceImage;
}

/** The selected image with its watermark, drawn from its downscaled copy on every change. */
export function WatermarkPreview({ label, settings, source }: WatermarkPreviewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(
    function renderPreview() {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const marked = renderWatermark(source.preview, source.bitmap, settings, source.previewScale);
      canvas.width = marked.width;
      canvas.height = marked.height;
      getContext2d(canvas).drawImage(marked, 0, 0);
    },
    [settings, source],
  );

  return (
    <ToolPreviewSurface className="min-h-64">
      <canvas
        ref={canvasRef}
        role="img"
        aria-label={label}
        className="block h-auto max-h-[60vh] w-auto max-w-full"
      />
    </ToolPreviewSurface>
  );
}
