"use client";
import type * as React from "react";

import { useEffect, useRef } from "react";

import type { SourceImage } from "../editing-kit/use-source-image";
import type { FrameSettings } from "./frame-layout";

import { ToolPreviewSurface } from "../../../../../../components/tools/tool-preview-surface";
import { getContext2d } from "../editing-kit/canvas";
import { renderFrame } from "./render-frame";

interface FramePreviewProps {
  readonly label: string;
  readonly settings: FrameSettings;
  readonly source: SourceImage;
}

export function FramePreview<Props extends FramePreviewProps>({
  label,
  settings,
  source,
}: Readonly<Props>): React.JSX.Element {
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

        aria-label={label}
        className="block h-auto max-h-[60vh] w-auto max-w-full"
      >
        {label}
      </canvas>
    </ToolPreviewSurface>
  );
}
