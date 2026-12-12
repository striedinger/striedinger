import type * as React from "react";

import { Text } from "@workspace/ui/components/text";

interface CaptionPreviewProps {
  readonly caption: string;
  readonly firstComment: string;
  readonly username: string;
}

export function CaptionPreview({
  caption,
  firstComment,
  username,
}: CaptionPreviewProps): React.JSX.Element {
  return (
    <div className="flex flex-col gap-3 rounded-ios-xl bg-ios-grouped-cell p-4">
      <div className="flex items-center gap-2.5">
        <span
          aria-hidden="true"
          className="size-8 rounded-full bg-linear-to-br from-ios-orange to-ios-purple"
        />
        <Text as="span" className="text-ios-subheadline font-semibold text-ios-label">
          {username}
        </Text>
      </div>
      <div aria-hidden="true" className="aspect-square w-full rounded-ios-md bg-ios-fill" />
      <Text className="text-ios-subheadline wrap-anywhere whitespace-pre-wrap text-ios-label">
        <span className="font-semibold">{username}</span> {caption}
      </Text>
      {firstComment ? (
        <Text className="border-t border-ios-separator pt-3 text-ios-subheadline wrap-anywhere whitespace-pre-wrap text-ios-label">
          <span className="font-semibold">{username}</span> {firstComment}
        </Text>
      ) : null}
    </div>
  );
}
