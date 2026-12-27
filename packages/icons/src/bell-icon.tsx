import type * as React from "react";

import type { IconProps } from "./icon-props";

export function BellIcon<Props extends IconProps>(props: Readonly<Props>): React.JSX.Element {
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
      <path d="M6.5 16.5V10.8a5.5 5.5 0 0 1 11 0v5.7l1.7 1.8H4.8ZM10 20.8h4" />
    </svg>
  );
}
