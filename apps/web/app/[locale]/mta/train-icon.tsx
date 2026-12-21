import type * as React from "react";

import { getRouteColor, getRouteTextColor } from "./route-colors";

interface TrainIconProps {
  readonly route: string;
  readonly size?: "default" | "small";
}

export function TrainIcon({ route, size = "default" }: TrainIconProps): React.JSX.Element {
  const color = getRouteColor(route);
  const textColor = getRouteTextColor(route);

  return (
    <svg
      viewBox="0 0 32 32"
      aria-hidden="true"
      className={`${size === "small" ? "size-5.5" : "size-8"} shrink-0`}
    >
      <circle cx="16" cy="16" r="16" fill={color} />
      <text
        x="16"
        y="16"
        dy="0.36em"
        textAnchor="middle"
        fill={textColor}
        fontFamily="'Helvetica Neue', Helvetica, Arial, sans-serif"
        fontSize={route.length > 1 ? 15 : 20}
        fontWeight="700"
        letterSpacing="-0.4"
      >
        {route}
      </text>
    </svg>
  );
}
