"use client";
import type * as React from "react";

import { useEffect, useRef } from "react";

import type { CombineLayout } from "./combine-layout";

import { ToolPreviewSurface } from "../../../../../../components/tools/tool-preview-surface";
import { scaleLayout } from "./combine-layout";
import { renderCombined } from "./render-combined";

interface CombinePreviewProps {
  readonly background: string | null;
  readonly images: readonly ImageBitmap[];
  readonly label: string;
  readonly layout: CombineLayout;
}

const maxPreviewWidth = 1200;
const maxPreviewHeight = 6000;

export function CombinePreview({
  background,
  images,
  label,
  layout,
}: CombinePreviewProps): React.JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(
    function drawPreview() {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const scale = Math.min(1, maxPreviewWidth / layout.width, maxPreviewHeight / layout.height);
      const rendered = renderCombined(images, scaleLayout(layout, scale), background, false);
      canvas.width = rendered.width;
      canvas.height = rendered.height;
      canvas.getContext("2d")?.drawImage(rendered, 0, 0);
    },
    [background, images, layout],
  );

  return (
    <ToolPreviewSurface className="max-h-[70vh] items-start overflow-auto">
      <canvas
        ref={canvasRef}

        aria-label={label}
        className="h-auto max-w-full shadow-ios-raised"
      >
        {label}
      </canvas>
    </ToolPreviewSurface>
  );
}
