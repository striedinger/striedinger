interface HtmlPreviewFrameProps {
  /** A complete HTML document that was sanitized before it got here. */
  html: string;
  title: string;
}

/**
 * Shows a document in a sandboxed frame with no script, form, or same-origin access, the way
 * it will print.
 */
export function HtmlPreviewFrame({ html, title }: HtmlPreviewFrameProps) {
  return (
    <iframe
      title={title}
      sandbox=""
      srcDoc={html}
      className="h-128 w-full rounded-ios-xl bg-white shadow-ios-raised"
    />
  );
}
