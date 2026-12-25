import type * as React from "react";

import type { IconProps } from "./icon-props";

export function CloudRainIcon<Props extends IconProps>(props: Readonly<Props>): React.JSX.Element {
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
      <path d="M7 14.5a4 4 0 0 1-.4-8 5.6 5.6 0 0 1 10.8-1.2A4.6 4.6 0 0 1 17 14.5Z" />
      <path d="m8.5 18-1 2.5M12.5 18l-1 2.5M16.5 18l-1 2.5" />
    </svg>
  );
}
