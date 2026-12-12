import type * as React from "react";

import type { IconProps } from "./icon-props";

export function ChevronLeftIcon<Props extends IconProps>(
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
      <path d="M15 4.5 7.5 12l7.5 7.5" />
    </svg>
  );
}
