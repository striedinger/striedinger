import type * as React from "react";

import { GoBackwardIcon } from "@workspace/icons/go-backward-icon";
import { GoForwardIcon } from "@workspace/icons/go-forward-icon";

interface NowPlayingSkipButtonProps {
  readonly direction: "backward" | "forward";
  readonly label: string;
  readonly onSkip: () => void;
  readonly seconds: number;
}

export function NowPlayingSkipButton({
  direction,
  label,
  onSkip,
  seconds,
}: NowPlayingSkipButtonProps): React.JSX.Element {
  return (
    <button
      type="button"
      aria-label={label}
      className="relative flex size-16 items-center justify-center rounded-full text-white outline-none focus-visible:bg-white/10 active:scale-90 active:opacity-60 motion-safe:transition-transform"
      onClick={onSkip}
    >
      {direction === "backward" ? (
        <GoBackwardIcon className="size-10" strokeWidth={1.8} />
      ) : (
        <GoForwardIcon className="size-10" strokeWidth={1.8} />
      )}
      <span
        aria-hidden="true"
        className="absolute pt-1 text-ios-caption1 leading-none font-bold tabular-nums"
      >
        {seconds}
      </span>
    </button>
  );
}
