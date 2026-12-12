"use client";
import type * as React from "react";

import { useEffect, useRef } from "react";

import type { DrawingCanvas } from "../batch-shared/drawing-canvas";

import { ToolPreviewSurface } from "../../../../../../components/tools/tool-preview-surface";

interface ContactSheetPreviewProps {
  readonly label: string;
  readonly render: () => DrawingCanvas | null;
}

const redrawDelay = 120;

export function ContactSheetPreview({
  label,
  render,
}: ContactSheetPreviewProps): React.JSX.Element {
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

        aria-label={label}
        className="h-auto max-w-full shadow-ios-raised"
      >
        {label}
      </canvas>
    </ToolPreviewSurface>
  );
}
