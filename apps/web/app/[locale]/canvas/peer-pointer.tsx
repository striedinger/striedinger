import type * as React from "react";

import type { Peer } from "./types";

interface PeerPointerProps {
  readonly peer: Peer;
  readonly scale: number;
}

export function PeerPointer<InputProps extends PeerPointerProps>({
  peer,
  scale,
}: Readonly<InputProps>): React.JSX.Element | null {
  const { identity, position } = peer;
  if (!position) return null;

  return (
    <div
      data-slot="peer-pointer"
      className="absolute top-0 left-0 flex items-start transition-transform duration-75 ease-linear motion-reduce:transition-none"
      style={{ transform: `translate(${position.x * scale}px, ${position.y * scale}px)` }}
    >
      <svg viewBox="0 0 20 20" className="size-5 shrink-0 drop-shadow-sm" aria-hidden="true">
        <path
          d="M1.5 1.5 7 17.5l3-6.8 6.9-2.9Z"
          fill={identity.color}
          stroke="white"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
      </svg>
      <span
        className="mt-4 -ml-1 rounded-full px-2.5 py-1 text-ios-caption1 font-semibold whitespace-nowrap text-white shadow-ios-raised"
        style={{ backgroundColor: identity.color }}
      >
        {identity.name}
      </span>
    </div>
  );
}
