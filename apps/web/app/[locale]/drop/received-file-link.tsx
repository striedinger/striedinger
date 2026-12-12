"use client";
import type * as React from "react";
import type { ReactNode } from "react";

import { useCallback, useSyncExternalStore } from "react";

interface ReceivedFileLinkProps {
  readonly blob: Blob;
  readonly children: ReactNode;
  readonly className: string;
  readonly label: string;
  readonly name: string;
}

const downloads = new WeakMap<Blob, { readonly url: string; users: number }>();

export function ReceivedFileLink<Props extends ReceivedFileLinkProps>({
  blob,
  children,
  className,
  label,
  name,
}: Readonly<Props>): React.JSX.Element {
  const subscribe = useCallback(
    function subscribeToBlob(notify: () => void) {
      let entry = downloads.get(blob);
      if (!entry) {
        entry = { url: URL.createObjectURL(blob), users: 0 };
        downloads.set(blob, entry);
      }
      entry.users += 1;
      notify();
      return function release() {
        if (--entry.users === 0) {
          downloads.delete(blob);
          URL.revokeObjectURL(entry.url);
        }
      };
    },
    [blob],
  );
  const href = useSyncExternalStore(
    subscribe,
    function readUrl() {
      return downloads.get(blob)?.url;
    },
    function readServerUrl(): string | undefined {
      return undefined;
    },
  );
  return (
    <a href={href} download={name} aria-label={label} className={className}>
      {children}
    </a>
  );
}
