import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";

interface MarkdownPreviewProps {
  readonly className?: string;
  readonly emptyLabel: string;
  readonly html: string;
  readonly label: string;
}

const previewTypographyClassName = cn(
  "text-ios-body wrap-break-word text-ios-label",
  "[&_h1]:border-b [&_h1]:border-ios-separator [&_h1]:pb-2 [&_h1]:text-ios-title1 [&_h1]:font-bold [&_h2]:border-b [&_h2]:border-ios-separator [&_h2]:pb-1.5 [&_h2]:text-ios-title2 [&_h2]:font-bold [&_h3]:text-ios-title3 [&_h3]:font-semibold [&_h4]:font-semibold [&_h5]:font-semibold [&_h6]:font-semibold [&_h6]:text-ios-secondary-label [&>*+*]:mt-4",
  "[&_a]:text-ios-tint [&_a]:underline [&_a]:underline-offset-2 [&_hr]:border-ios-separator [&_img]:inline-block [&_img]:max-w-full [&_img]:rounded-ios-md",
  "[&_li+li]:mt-1 [&_li:has(>input)]:list-none [&_li>input]:mr-2 [&_li>input]:accent-ios-tint [&_ol]:list-decimal [&_ol]:pl-6 [&_ul]:list-disc [&_ul]:pl-6",
  "[&_blockquote]:border-l-4 [&_blockquote]:border-ios-separator [&_blockquote]:pl-4 [&_blockquote]:text-ios-secondary-label",
  "[&_code]:rounded-ios-xs [&_code]:bg-ios-fill [&_code]:px-1 [&_code]:font-mono [&_code]:text-ios-subheadline [&_pre]:overflow-x-auto [&_pre]:rounded-ios-lg [&_pre]:bg-ios-tertiary-fill [&_pre]:px-4 [&_pre]:py-3 [&_pre_code]:bg-transparent [&_pre_code]:p-0",
  "[&_table]:block [&_table]:max-w-full [&_table]:border-collapse [&_table]:overflow-x-auto [&_td]:border [&_td]:border-ios-separator [&_td]:px-3 [&_td]:py-1.5 [&_th]:border [&_th]:border-ios-separator [&_th]:bg-ios-fill [&_th]:px-3 [&_th]:py-1.5 [&_th]:font-semibold",
  "[&_.hljs-attr]:text-ios-orange [&_.hljs-comment]:text-ios-secondary-label [&_.hljs-keyword]:text-ios-purple [&_.hljs-literal]:text-ios-purple [&_.hljs-meta]:text-ios-orange [&_.hljs-number]:text-ios-blue [&_.hljs-string]:text-ios-red [&_.hljs-title]:text-ios-blue [&_.hljs-type]:text-ios-green [&_.hljs-variable]:text-ios-green",
);

export function MarkdownPreview({
  className,
  emptyLabel,
  html,
  label,
}: MarkdownPreviewProps): React.JSX.Element {
  return (
    <section
      aria-label={label}
      className={cn(
        "min-h-88 overflow-auto rounded-ios-xl bg-ios-grouped-cell px-5 py-4 lg:min-h-128",
        className,
      )}
    >
      {html ? (
        <div
          className={previewTypographyClassName}

          ref={function renderPreview<ElementType extends HTMLDivElement>(
            element: Readonly<ElementType> | null,
          ) {
            if (element) {
              const parsed = new DOMParser().parseFromString(html, "text/html");
              element.replaceChildren(...parsed.body.childNodes);
            }
          }}
        />
      ) : (
        <Text className="text-ios-body text-ios-tertiary-label">{emptyLabel}</Text>
      )}
    </section>
  );
}
