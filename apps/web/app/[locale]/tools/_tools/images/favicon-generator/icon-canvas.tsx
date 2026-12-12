"use client";
import type * as React from "react";

import type { ReadonlyValue } from "../../../../../../lib/values";
import type { IconFile } from "./favicon-files";

import { drawIcon, type IconDesign, type IconImage } from "./icon-design";

interface IconCanvasProps {
  readonly className?: string;
  readonly design: IconDesign;
  readonly image: IconImage | undefined;
  readonly kind: IconFile["kind"];
  readonly size: number;
}

export function IconCanvas<Props extends IconCanvasProps>({
  className,
  design,
  image,
  kind,
  size,
}: Readonly<Props>): React.JSX.Element {
  return (
    <canvas
      aria-hidden="true"
      className={className}
      style={{ width: size, height: size }}
      ref={function renderIcon<CanvasType extends HTMLCanvasElement>(
        canvas: ReadonlyValue<CanvasType> | null,
      ) {
        if (!canvas) return;
        const pixels = Math.round(size * Math.min(3, window.devicePixelRatio || 1));
        Object.assign(canvas, { width: pixels, height: pixels });
        drawIcon(canvas, pixels, design, image, kind);
      }}
    />
  );
}
