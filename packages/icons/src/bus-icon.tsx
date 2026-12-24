import type * as React from "react";

import type { IconProps } from "./icon-props";

export function BusIcon<Props extends IconProps>(props: Readonly<Props>): React.JSX.Element {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      <rect x="4.5" y="3.5" width="15" height="14" rx="2.5" />
      <path d="M4.5 12h15" />
      <path d="M8.5 6.5h7" />
      <path d="M8 14.8h.01M16 14.8h.01" />
      <path d="M7 17.5v2.5M17 17.5v2.5" />
    </svg>
  );
}
