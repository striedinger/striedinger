"use client";
import type * as React from "react";

import { useEffect, useRef } from "react";

import type { SourceImage } from "../editing-kit/use-source-image";
import type { WatermarkSettings } from "./watermark-layout";

import { ToolPreviewSurface } from "../../../../../../components/tools/tool-preview-surface";
import { getContext2d } from "../editing-kit/canvas";
import { renderWatermark } from "./render-watermark";

interface WatermarkPreviewProps {
  readonly label: string;
  readonly settings: WatermarkSettings;
  readonly source: SourceImage;
}

export function WatermarkPreview<Props extends WatermarkPreviewProps>({
  label,
  settings,
  source,
}: Readonly<Props>): React.JSX.Element {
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

        aria-label={label}
        className="block h-auto max-h-[60vh] w-auto max-w-full"
      >
        {label}
      </canvas>
    </ToolPreviewSurface>
  );
}
