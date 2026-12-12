import type * as React from "react";

import type { IconProps } from "./icon-props";

export function ArrowUpRightIcon<Props extends IconProps>(
  props: Readonly<Props>,
): React.JSX.Element {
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
      <path d="M7 17 17 7M8.5 7H17v8.5" />
    </svg>
  );
}
