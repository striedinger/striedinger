"use client";

import { useEffect, useRef } from "react";

import type { SourceImage } from "../editing-kit/use-source-image";
import type { FrameSettings } from "./frame-layout";

import { ToolPreviewSurface } from "../../../../../../components/tools/tool-preview-surface";
import { getContext2d } from "../editing-kit/canvas";
import { renderFrame } from "./render-frame";

interface FramePreviewProps {
  label: string;
  settings: FrameSettings;
  source: SourceImage;
}

/** The selected image framed, drawn from its downscaled copy on every change. */
export function FramePreview({ label, settings, source }: FramePreviewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(
    function renderPreview() {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const framed = renderFrame(source.preview, source.bitmap, settings, source.previewScale);
      canvas.width = framed.width;
      canvas.height = framed.height;
      getContext2d(canvas).drawImage(framed, 0, 0);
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
