import type { CSSProperties } from "react";

import { cn } from "@workspace/ui/lib/utils";

interface SvgPreviewProps {
  aspectRatio?: number;
  className?: string;
  label: string;
  svg: string;
}

export function SvgPreview({ aspectRatio, className, label, svg }: SvgPreviewProps) {
  return (
    <div
      role="img"
      aria-label={label}
      className={cn("bg-contain bg-center bg-no-repeat", className)}
      style={
        {
          aspectRatio,
          backgroundImage: `url("data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}")`,
        } as CSSProperties
      }
    />
  );
}
