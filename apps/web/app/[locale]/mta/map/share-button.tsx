"use client";
import type * as React from "react";

import { CheckIcon } from "@workspace/icons/check-icon";
import { ShareUpIcon } from "@workspace/icons/share-up-icon";
import { useEffect, useState } from "react";

import type { SubwayMapLabels } from "./types";

import { copyText } from "../../../../lib/copy-text";
import { shareLink } from "../../../../lib/share-link";

interface ShareButtonProps {
  readonly labels: SubwayMapLabels;
  readonly route: string | null;
  readonly title: string;
}

const confirmationMilliseconds = 2_000;

export function ShareButton<Props extends ShareButtonProps>({
  labels,
  route,
  title,
}: Readonly<Props>): React.JSX.Element {
  const [isCopied, setIsCopied] = useState(false);

  useEffect(
    function hideConfirmation(): (() => void) | undefined {
      if (!isCopied) return undefined;
      const timeoutId = window.setTimeout(function clearConfirmation() {
        setIsCopied(false);
      }, confirmationMilliseconds);
      return function cancelTimeout() {
        window.clearTimeout(timeoutId);
      };
    },
    [isCopied],
  );

  async function share() {
    const link = new URL(window.location.href);
    if (route !== null) link.searchParams.set("route", route);
    const url = link.toString();
    if (window.matchMedia("(pointer: coarse)").matches)
      setIsCopied((await shareLink(title, url)) === "copied");
    else setIsCopied(await copyText(url));
  }

  return (
    <button
      type="button"
      aria-label={isCopied ? labels.linkCopied : labels.shareLink}
      className="absolute top-6 right-15 z-20 flex h-9 min-w-9 items-center justify-center gap-1.5 rounded-full bg-ios-tertiary-fill text-ios-secondary-label outline-none before:absolute before:-inset-1 hover:text-ios-label focus-visible:ring-2 focus-visible:ring-ios-tint/50 active:scale-90 active:opacity-60 motion-safe:transition-[transform,opacity] motion-safe:duration-150 sm:top-safe-plus-21 [&_svg]:size-4.5"
      onClick={function handleShare() {
        void share();
      }}
    >
      {isCopied ? <CheckIcon className="text-ios-green" /> : <ShareUpIcon />}
      <span
        aria-live="polite"
        className={
          isCopied
            ? "absolute top-full right-0 mt-1.5 rounded-full bg-ios-label px-2.5 py-1 text-ios-caption1 font-medium whitespace-nowrap text-ios-grouped-cell fade-in motion-safe:animate-in"
            : "sr-only"
        }
      >
        {isCopied ? labels.linkCopied : ""}
      </span>
    </button>
  );
}
