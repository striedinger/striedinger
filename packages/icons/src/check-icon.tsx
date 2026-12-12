import type * as React from "react";

import type { IconProps } from "./icon-props";

export function CheckIcon<Props extends IconProps>(props: Readonly<Props>): React.JSX.Element {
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
      <path d="m5 12 4 4L19 6" />
    </svg>
  );
}
