"use client";

import type { SyntheticEvent } from "react";

interface BlobImageProps {
  alt: string;
  blob: Blob;
  className?: string;
  onError?: (event: SyntheticEvent<HTMLImageElement>) => void;
}

export function BlobImage({ alt, blob, className, onError }: BlobImageProps) {
  return (
    // oxlint-disable-next-line nextjs/no-img-element
    <img
      alt={alt}
      className={className}
      decoding="async"
      draggable={false}
      onError={onError}
      ref={function showBlob(image) {
        if (!image) return undefined;
        const url = URL.createObjectURL(blob);
        image.src = url;
        return function releaseBlobUrl() {
          URL.revokeObjectURL(url);
        };
      }}
    />
  );
}
