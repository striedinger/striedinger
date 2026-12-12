interface HtmlPreviewFrameProps {
  html: string;
  title: string;
}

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
