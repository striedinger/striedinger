import type * as React from "react";

import type { IconProps } from "./icon-props";

export function WrenchIcon<Props extends IconProps>(props: Readonly<Props>): React.JSX.Element {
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
      <path d="M15.5 3.5a4.5 4.5 0 0 0-4.2 6.1L4 16.9V20h3.1l7.3-7.3a4.5 4.5 0 0 0 6.1-4.2l-2.8 2.8-3-.8-.8-3 2.8-2.8Z" />
    </svg>
  );
}
