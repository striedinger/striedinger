import type * as React from "react";
interface HtmlPreviewFrameProps {
  readonly html: string;
  readonly title: string;
}

export function HtmlPreviewFrame({ html, title }: HtmlPreviewFrameProps): React.JSX.Element {
  return (
    <iframe
      title={title}
      sandbox=""
      srcDoc={html}
      className="h-128 w-full rounded-ios-xl bg-white shadow-ios-raised"
    />
  );
}
