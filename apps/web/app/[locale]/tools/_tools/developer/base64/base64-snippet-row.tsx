import { Text } from "@workspace/ui/components/text";

import { ToolCopyButton } from "../../../../../../components/tools/tool-copy-button";

interface Base64SnippetRowProps {
  copiedLabel: string;
  copyLabel: string;
  label: string;
  /** Characters shown before the value is cut off; the copy button copies all of it. */
  previewLength?: number;
  value: string;
}

/** A list row with a long value cut to a short preview and a button that copies all of it. */
export function Base64SnippetRow({
  copiedLabel,
  copyLabel,
  label,
  previewLength = 180,
  value,
}: Base64SnippetRowProps) {
  const preview = value.length > previewLength ? `${value.slice(0, previewLength)}…` : value;

  return (
    <li className="relative flex flex-col gap-1.5 px-4 py-2.75 not-last:after:absolute not-last:after:right-0 not-last:after:bottom-0 not-last:after:left-4 not-last:after:h-px not-last:after:scale-y-50 not-last:after:bg-ios-separator">
      <span className="flex items-center justify-between gap-3">
        <Text as="span" className="text-ios-footnote text-ios-secondary-label">
          {label}
        </Text>
        <ToolCopyButton label={copyLabel} copiedLabel={copiedLabel} value={value} />
      </span>
      <Text
        as="span"
        family="mono"
        className="line-clamp-3 text-ios-subheadline wrap-anywhere text-ios-label"
      >
        {preview}
      </Text>
    </li>
  );
}
