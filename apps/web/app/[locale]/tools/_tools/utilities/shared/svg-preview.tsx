import type * as React from "react";

import { cn } from "@workspace/ui/lib/utils";

interface SvgPreviewProps {
  readonly aspectRatio?: number;
  readonly className?: string;
  readonly label: string;
  readonly svg: string;
}

export function SvgPreview({
  aspectRatio,
  className,
  label,
  svg,
}: SvgPreviewProps): React.JSX.Element {
  return (
    <figure
      aria-label={label}
      className={cn("bg-contain bg-center bg-no-repeat", className)}
      style={{
        aspectRatio,
        backgroundImage: `url("data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}")`,
      }}
    />
  );
}
