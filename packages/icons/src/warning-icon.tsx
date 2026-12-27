import type * as React from "react";

import type { IconProps } from "./icon-props";

export function WarningIcon<Props extends IconProps>(props: Readonly<Props>): React.JSX.Element {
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
      <path d="M12 4 2.8 19.8h18.4ZM12 10v4.4M12 17v.1" />
    </svg>
  );
}
