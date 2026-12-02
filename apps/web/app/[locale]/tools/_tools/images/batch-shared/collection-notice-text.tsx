import { Text } from "@workspace/ui/components/text";

import type { ImageCollectionNotice } from "./use-image-collection";

import { formatMessage } from "../../../../../../components/tools/tool-messages";

interface CollectionNoticeTextProps {
  labels: {
    /** Contains `{count}`. */
    rejected: string;
    /** Contains `{count}` and `{max}`. */
    skipped: string;
  };
  maxFiles: number;
  notice: ImageCollectionNotice | null;
}

/** Explains, in red, which added files were left out and why. */
export function CollectionNoticeText({ labels, maxFiles, notice }: CollectionNoticeTextProps) {
  if (!notice) return null;
  const parts = [
    notice.rejected > 0 ? formatMessage(labels.rejected, { count: notice.rejected }) : "",
    notice.skippedOverLimit > 0
      ? formatMessage(labels.skipped, { count: notice.skippedOverLimit, max: maxFiles })
      : "",
  ].filter(Boolean);
  return (
    <Text role="alert" className="px-5 text-ios-footnote text-ios-red">
      {parts.join(" ")}
    </Text>
  );
}
