"use client";
import type * as React from "react";

import { useEffect, useRef } from "react";

interface CompareCanvasProps {
  readonly className?: string;
  readonly image: ImageData;
  readonly label: string;
  readonly width: string;
}

export function CompareCanvas<Props extends CompareCanvasProps>({
  className,
  image,
  label,
  width,
}: Readonly<Props>): React.JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(
    function drawImage() {
      const canvas = canvasRef.current;
      if (!canvas) return;
      canvas.width = image.width;
      canvas.height = image.height;
      canvas.getContext("2d")?.putImageData(image, 0, 0);
    },
    [image],
  );

  return (
    <canvas ref={canvasRef} aria-label={label} className={className} style={{ width }}>
      {label}
    </canvas>
  );
}
