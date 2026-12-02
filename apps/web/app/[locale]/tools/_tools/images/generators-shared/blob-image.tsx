"use client";

interface BlobImageProps {
  alt: string;
  blob: Blob;
  className?: string;
}

/** Shows an in-memory image through an object URL that lives exactly as long as the element. */
export function BlobImage({ alt, blob, className }: BlobImageProps) {
  return (
    // oxlint-disable-next-line nextjs/no-img-element -- Object URLs of local files cannot go through next/image.
    <img
      alt={alt}
      className={className}
      decoding="async"
      draggable={false}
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
