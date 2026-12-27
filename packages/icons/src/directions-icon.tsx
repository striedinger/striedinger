import type * as React from "react";

import type { IconProps } from "./icon-props";

export function DirectionsIcon<Props extends IconProps>(props: Readonly<Props>): React.JSX.Element {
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
      <path d="M12 2.8 21.2 12 12 21.2 2.8 12ZM9 14.5v-3h6M13 9.3l2.2 2.2-2.2 2.2" />
    </svg>
  );
}
