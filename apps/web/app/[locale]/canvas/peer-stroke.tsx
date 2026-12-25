import type * as React from "react";

import { PEN_BY_ID, strokePath } from "drawesome";

import type { LiveStroke } from "./live-update";

import { copyPoints } from "./shared-stroke";

interface PeerStrokeProps {
  readonly stroke: LiveStroke;
}

export function PeerStroke<InputProps extends PeerStrokeProps>({
  stroke,
}: Readonly<InputProps>): React.JSX.Element | null {
  const { color, opacity, size, tool } = stroke.style;
  if (tool === "eraser") return null;

  return (
    <path
      d={strokePath(tool, size, copyPoints(stroke.points), false, { simulatePressure: true })}
      fill={color}
      fillOpacity={opacity}
      className={PEN_BY_ID[tool].blend === "multiply" ? "mix-blend-multiply" : undefined}
    />
  );
}
