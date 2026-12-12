import type * as React from "react";

import type { IconProps } from "./icon-props";

export function PauseFillIcon<Props extends IconProps>(props: Readonly<Props>): React.JSX.Element {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false" {...props}>
      <rect x="5.5" y="4" width="4.5" height="16" rx="1.3" />
      <rect x="14" y="4" width="4.5" height="16" rx="1.3" />
    </svg>
  );
}
