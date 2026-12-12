import type * as React from "react";

import { Text } from "@workspace/ui/components/text";

import type { ImageCollectionNotice } from "./use-image-collection";

import { formatMessage } from "../../../../../../components/tools/tool-messages";

interface CollectionNoticeTextProps {
  readonly labels: {
    readonly rejected: string;
    readonly skipped: string;
  };
  readonly maxFiles: number;
  readonly notice: ImageCollectionNotice | null;
}

export function CollectionNoticeText({
  labels,
  maxFiles,
  notice,
}: CollectionNoticeTextProps): React.JSX.Element | null {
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
