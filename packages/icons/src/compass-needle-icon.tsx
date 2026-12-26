import type * as React from "react";

import type { IconProps } from "./icon-props";

export function CompassNeedleIcon<Props extends IconProps>(
  props: Readonly<Props>,
): React.JSX.Element {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" {...props}>
      <path d="M12 2.5 16 12H8Z" fill="#ea4335" />
      <path d="M12 21.5 8 12h8Z" fill="#9aa0a6" />
    </svg>
  );
}
