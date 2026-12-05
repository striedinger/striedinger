"use client";

import type { SyntheticEvent } from "react";

interface BlobImageProps {
  alt: string;
  blob: Blob;
  className?: string;
  onError?: (event: SyntheticEvent<HTMLImageElement>) => void;
}

/**
 * Shows an in-memory image through an object URL that lives exactly as long as the element is
 * shown, so it is recreated when Next.js shows a page again that it kept hidden.
 */
export function BlobImage({ alt, blob, className, onError }: BlobImageProps) {
  return (
    // oxlint-disable-next-line nextjs/no-img-element -- Object URLs of local files cannot go through next/image.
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
