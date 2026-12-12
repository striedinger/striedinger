"use client";
import type * as React from "react";

import { useEffect, useRef } from "react";

import type { AsciiArt } from "./ascii-art";

import { renderAsciiImage } from "./render-ascii";

interface AsciiPreviewProps {
  readonly art: AsciiArt;
  readonly background: string;
  readonly label: string;
}

export function AsciiPreview<Props extends AsciiPreviewProps>({
  art,
  background,
  label,
}: Readonly<Props>): React.JSX.Element {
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

      aria-label={label}
      className="block h-auto w-full rounded-ios-xl"
    >
      {label}
    </canvas>
  );
}
