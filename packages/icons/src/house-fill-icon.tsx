import type * as React from "react";

import type { IconProps } from "./icon-props";

export function HouseFillIcon<Props extends IconProps>(props: Readonly<Props>): React.JSX.Element {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false" {...props}>
      <path d="M3 10.9 12 3.3l9 7.6v8.4a1.7 1.7 0 0 1-1.7 1.7H15v-6.2a.8.8 0 0 0-.8-.8H9.8a.8.8 0 0 0-.8.8V21H4.7A1.7 1.7 0 0 1 3 19.3Z" />
    </svg>
  );
}
