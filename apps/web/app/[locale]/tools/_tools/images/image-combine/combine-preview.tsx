"use client";

import { useEffect, useRef } from "react";

import type { CombineLayout } from "./combine-layout";

import { ToolPreviewSurface } from "../../../../../../components/tools/tool-preview-surface";
import { scaleLayout } from "./combine-layout";
import { renderCombined } from "./render-combined";

interface CombinePreviewProps {
  background: string | null;
  images: readonly ImageBitmap[];
  label: string;
  layout: CombineLayout;
}

const maxPreviewWidth = 1200;
const maxPreviewHeight = 6000;

/** A downscaled rendering of the combined image that scrolls when it is very tall. */
export function CombinePreview({ background, images, label, layout }: CombinePreviewProps) {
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
        role="img"
        aria-label={label}
        className="h-auto max-w-full shadow-ios-raised"
      />
    </ToolPreviewSurface>
  );
}
