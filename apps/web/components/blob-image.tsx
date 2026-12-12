"use client";
import type * as React from "react";
import type { SyntheticEvent } from "react";

interface BlobImageProps {
  readonly alt: string;
  readonly blob: Blob;
  readonly className?: string;
  readonly onError?: <EventType extends SyntheticEvent<HTMLImageElement>>(
    event: Readonly<EventType>,
  ) => void;
}

export function BlobImage({ alt, blob, className, onError }: BlobImageProps): React.JSX.Element {
  return (
    <picture className="contents">
      <img
        alt={alt}
        className={className}
        decoding="async"
        draggable={false}
        onError={onError}
        ref={function showBlob<ImageType extends HTMLImageElement>(
          image: Readonly<ImageType> | null,
        ): (() => void) | undefined {
          if (!image) return undefined;
          const url = URL.createObjectURL(blob);
          image.setAttribute("src", url);
          return function releaseBlobUrl() {
            URL.revokeObjectURL(url);
          };
        }}
      />
    </picture>
  );
}
