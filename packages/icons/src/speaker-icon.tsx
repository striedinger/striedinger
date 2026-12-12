import type * as React from "react";

import type { IconProps } from "./icon-props";

export function SpeakerIcon<Props extends IconProps>(props: Readonly<Props>): React.JSX.Element {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false" {...props}>
      <path d="M3.5 9.6c0-.6.5-1.1 1.1-1.1h2.6l4.2-3.7a.8.8 0 0 1 1.3.6v13.2a.8.8 0 0 1-1.3.6l-4.2-3.7H4.6c-.6 0-1.1-.5-1.1-1.1Z" />
    </svg>
  );
}
