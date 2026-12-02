"use client";

import { useEffect, useRef } from "react";

import type { DrawingCanvas } from "../batch-shared/drawing-canvas";

import { ToolPreviewSurface } from "../../../../../../components/tools/tool-preview-surface";

interface ContactSheetPreviewProps {
  label: string;
  /** Draws the sheet at preview size. */
  render: () => DrawingCanvas | null;
}

const redrawDelay = 120;

/** Shows the current sheet, redrawn shortly after the settings stop changing. */
export function ContactSheetPreview({ label, render }: ContactSheetPreviewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(
    function drawPreview() {
      const timeoutId = window.setTimeout(function redraw() {
        const canvas = canvasRef.current;
        const sheet = render();
        if (!canvas || !sheet) return;
        canvas.width = sheet.width;
        canvas.height = sheet.height;
        canvas.getContext("2d")?.drawImage(sheet, 0, 0);
      }, redrawDelay);
      return function cancelRedraw() {
        window.clearTimeout(timeoutId);
      };
    },
    [render],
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
