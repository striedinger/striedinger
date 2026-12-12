"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { useSyncExternalStore } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { ResizableRectMessageKey } from "./resizable-rect-messages";

interface ResizableRectKeyboardHintProps {
  readonly messages: ToolMessages<ResizableRectMessageKey>;
}

function subscribeToNothing() {
  return function unsubscribe() {};
}

function isApplePlatform() {
  return /Mac|iPhone|iPad|iPod/u.test(navigator.platform || navigator.userAgent);
}

function isNotApplePlatform() {
  return false;
}

export function ResizableRectKeyboardHint({
  messages,
}: ResizableRectKeyboardHintProps): React.JSX.Element {
  const usesOptionKey = useSyncExternalStore(
    subscribeToNothing,
    isApplePlatform,
    isNotApplePlatform,
  );
  return (
    <Text className="hidden px-5 text-ios-footnote text-ios-secondary-label peer-has-[:focus-visible]:block pointer-fine:block">
      {usesOptionKey
        ? messages["Use the arrow keys to move the box. Hold Option to resize it."]
        : messages["Use the arrow keys to move the box. Hold Alt to resize it."]}
    </Text>
  );
}
