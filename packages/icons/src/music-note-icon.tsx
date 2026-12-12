import type * as React from "react";

import type { IconProps } from "./icon-props";

export function MusicNoteIcon<Props extends IconProps>(props: Readonly<Props>): React.JSX.Element {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false" {...props}>
      <path d="M19 3.6v11.6a3.2 3.2 0 1 1-1.8-2.9V7.7l-7.6 1.7v7.8a3.2 3.2 0 1 1-1.8-2.9V5.6c0-.5.3-.9.8-1l9.2-2a1 1 0 0 1 1.2 1Z" />
    </svg>
  );
}
