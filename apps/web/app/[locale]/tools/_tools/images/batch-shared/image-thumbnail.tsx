import type * as React from "react";

import { cn } from "@workspace/ui/lib/utils";

interface ImageThumbnailProps {
  readonly alt: string;
  readonly className?: string;
  readonly src: string;
}

export function ImageThumbnail({ alt, className, src }: ImageThumbnailProps): React.JSX.Element {
  return (
    <picture className="contents">
      <img
        src={src}
        alt={alt}
        draggable={false}
        decoding="async"
        className={cn("size-10 shrink-0 rounded-ios-sm bg-ios-fill object-cover", className)}
      />
    </picture>
  );
}
