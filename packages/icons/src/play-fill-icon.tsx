import type * as React from "react";

import type { IconProps } from "./icon-props";

export function PlayFillIcon<Props extends IconProps>(props: Readonly<Props>): React.JSX.Element {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false" {...props}>
      <path d="M7 4.9v14.2a1.1 1.1 0 0 0 1.7.9l11.1-7.1a1.1 1.1 0 0 0 0-1.8L8.7 4A1.1 1.1 0 0 0 7 4.9Z" />
    </svg>
  );
}
