"use client";

import { useEffect, useRef } from "react";

import type { AsciiArt } from "./ascii-art";

import { renderAsciiImage } from "./render-ascii";

interface AsciiPreviewProps {
  art: AsciiArt;
  background: string;
  label: string;
}

/** The colored art drawn on a canvas, which stays fast where thousands of colored spans would not. */
export function AsciiPreview({ art, background, label }: AsciiPreviewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(
    function drawArt() {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rendered = renderAsciiImage(art, {
        background,
        colored: true,
        fontSize: 12,
        foreground: "#ffffff",
      });
      canvas.width = rendered.width;
      canvas.height = rendered.height;
      canvas.getContext("2d")?.drawImage(rendered, 0, 0);
    },
    [art, background],
  );

  return (
    <canvas
      ref={canvasRef}
      role="img"
      aria-label={label}
      className="block h-auto w-full rounded-ios-xl"
    />
  );
}
