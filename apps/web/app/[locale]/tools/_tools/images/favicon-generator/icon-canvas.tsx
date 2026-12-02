"use client";

import type { IconFile } from "./favicon-files";

import { drawIcon, type IconDesign, type IconImage } from "./icon-design";

interface IconCanvasProps {
  className?: string;
  design: IconDesign;
  image: IconImage | undefined;
  kind: IconFile["kind"];
  /** The icon's size in CSS pixels; it draws at the screen's pixel density. */
  size: number;
}

/** A live rendering of the icon, as crisp as the screen allows. */
export function IconCanvas({ className, design, image, kind, size }: IconCanvasProps) {
  return (
    <canvas
      aria-hidden="true"
      className={className}
      style={{ width: size, height: size }}
      ref={function renderIcon(canvas) {
        if (!canvas) return;
        const pixels = Math.round(size * Math.min(3, window.devicePixelRatio || 1));
        canvas.width = pixels;
        canvas.height = pixels;
        drawIcon(canvas, pixels, design, image, kind);
      }}
    />
  );
}
