"use client";

import { Text } from "@workspace/ui/components/text";
import { useSyncExternalStore } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { ResizableRectMessageKey } from "./resizable-rect-messages";

interface ResizableRectKeyboardHintProps {
  messages: ToolMessages<ResizableRectMessageKey>;
}

function subscribeToNothing() {
  return function unsubscribe() {
    return undefined;
  };
}

function isApplePlatform() {
  return /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent);
}

function isNotApplePlatform() {
  return false;
}

/**
 * The keyboard controls for the boxes in a preview, for people with a precise pointer or once a
 * box has keyboard focus. Render it right after a `peer` element that contains the boxes.
 */
export function ResizableRectKeyboardHint({ messages }: ResizableRectKeyboardHintProps) {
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
