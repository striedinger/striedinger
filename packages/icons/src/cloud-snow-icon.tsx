import type * as React from "react";

import type { IconProps } from "./icon-props";

export function CloudSnowIcon<Props extends IconProps>(props: Readonly<Props>): React.JSX.Element {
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
      <path d="M8 18.2h.01M12 18.2h.01M16 18.2h.01M10 21h.01M14 21h.01" />
    </svg>
  );
}
