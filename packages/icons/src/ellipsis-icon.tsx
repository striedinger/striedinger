import type * as React from "react";

import type { IconProps } from "./icon-props";

export function EllipsisIcon<Props extends IconProps>(props: Readonly<Props>): React.JSX.Element {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false" {...props}>
      <circle cx="5" cy="12" r="2" />
      <circle cx="12" cy="12" r="2" />
      <circle cx="19" cy="12" r="2" />
    </svg>
  );
}
