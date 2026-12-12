import type * as React from "react";

import { Text } from "@workspace/ui/components/text";

interface RatioPreviewProps {
  readonly height: number;
  readonly label: string;
  readonly width: number;
}

export function RatioPreview({ height, label, width }: RatioPreviewProps): React.JSX.Element {
  return (
    <div className="relative flex h-56 items-center justify-center rounded-ios-xl bg-ios-grouped-cell p-4">
      <svg
        className="size-full"
        viewBox={`0 0 ${String(width)} ${String(height)}`}
        preserveAspectRatio="xMidYMid meet"
        aria-hidden="true"
      >
        <rect
          width={width}
          height={height}
          className="fill-ios-tint/15 stroke-ios-tint"
          strokeWidth={2}
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <Text as="span" className="absolute text-ios-title3 font-semibold text-ios-tint tabular-nums">
        {label}
      </Text>
    </div>
  );
}
