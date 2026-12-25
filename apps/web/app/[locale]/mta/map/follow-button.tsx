import type * as React from "react";

import { CrosshairIcon } from "@workspace/icons/crosshair-icon";

import type { SubwayMapLabels } from "./types";

interface FollowButtonProps {
  readonly labels: SubwayMapLabels;
  readonly onFollow: () => void;
}

export function FollowButton<Props extends FollowButtonProps>({
  labels,
  onFollow,
}: Readonly<Props>): React.JSX.Element {
  return (
    <button
      type="button"
      className="pointer-events-auto flex h-11 items-center gap-2 rounded-full bg-ios-tint pr-5 pl-4 text-ios-subheadline font-semibold text-white shadow-ios-raised outline-none focus-visible:ring-2 focus-visible:ring-ios-tint/50 active:scale-95 motion-safe:transition-transform dark:text-black [&_svg]:size-5"
      onClick={onFollow}
    >
      <CrosshairIcon />
      {labels.follow}
    </button>
  );
}
