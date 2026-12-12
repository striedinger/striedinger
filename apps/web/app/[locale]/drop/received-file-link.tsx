"use client";

import type { ReactNode } from "react";

interface ReceivedFileLinkProps {
  blob: Blob;
  children: ReactNode;
  className: string;
  label: string;
  name: string;
}

export function ReceivedFileLink({
  blob,
  children,
  className,
  label,
  name,
}: ReceivedFileLinkProps) {
  return (
    // oxlint-disable-next-line jsx-a11y/anchor-is-valid
    <a
      ref={function linkBlob(link) {
        if (!link) return undefined;
        const url = URL.createObjectURL(blob);
        link.href = url;
        return function releaseBlobUrl() {
          link.removeAttribute("href");
          URL.revokeObjectURL(url);
        };
      }}
      download={name}
      aria-label={label}
      className={className}
    >
      {children}
    </a>
  );
}
