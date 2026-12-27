import type * as React from "react";

import type { IconProps } from "./icon-props";

export function WalkIcon<Props extends IconProps>(props: Readonly<Props>): React.JSX.Element {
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
      <path d="M13.2 4.6v.1M9.4 20.8l2.2-6.1-2.4-2.3 1.3-4.7 3 .2 1.6 3 2.9 1M10.5 7.7 7.3 9.6l-.7 3.2M11.6 14.7l2.9 2.3.8 3.8" />
    </svg>
  );
}
