"use client";

import type { ReactNode } from "react";

interface ReceivedFileLinkProps {
  blob: Blob;
  children: ReactNode;
  className: string;
  label: string;
  name: string;
}

/**
 * Downloads a received file through an object URL that lives exactly as long as the link is
 * shown, so it works again when Next.js shows the page it kept hidden.
 */
export function ReceivedFileLink({
  blob,
  children,
  className,
  label,
  name,
}: ReceivedFileLinkProps) {
  return (
    // oxlint-disable-next-line jsx-a11y/anchor-is-valid -- The ref sets the href to an object URL for as long as the link is shown.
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
