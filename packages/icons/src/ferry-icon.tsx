import type * as React from "react";

import type { IconProps } from "./icon-props";

export function FerryIcon<Props extends IconProps>(props: Readonly<Props>): React.JSX.Element {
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
      <path d="M12 2.5v3" />
      <path d="M6.5 11.5v-6h11v6" />
      <path d="M12 9.5 3.5 12.5l2.2 5M12 9.5l8.5 3-2.2 5" />
      <path d="M2.5 20.5c1.6 0 1.6-1 3.2-1s1.6 1 3.1 1 1.6-1 3.2-1 1.6 1 3.1 1 1.6-1 3.2-1 1.6 1 3.2 1" />
    </svg>
  );
}
