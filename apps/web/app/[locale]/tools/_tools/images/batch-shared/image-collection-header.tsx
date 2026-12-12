"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosFileDropZone } from "../../../../../../components/ios/ios-file-drop-zone";
import { ToolFileButton } from "../../../../../../components/tools/tool-file-button";
import { hasText } from "../../../../../../lib/values";

interface ImageCollectionHeaderLabels {
  readonly add: string;
  readonly clear: string;
  readonly drop: string;
  readonly summary: string;
}

interface ImageCollectionHeaderProps {
  readonly allowFolder?: boolean;
  readonly folderLabel?: string;
  readonly labels: ImageCollectionHeaderLabels;
  readonly onClear: () => void;
  readonly onFiles: (files: readonly File[]) => void;
}

export function ImageCollectionHeader({
  allowFolder = false,
  folderLabel,
  labels,
  onClear,
  onFiles,
}: ImageCollectionHeaderProps): React.JSX.Element {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 px-1">
      <Text
        aria-live="polite"
        className="px-4 text-ios-subheadline font-semibold text-ios-secondary-label"
      >
        {labels.summary}
      </Text>
      <div className="flex flex-wrap items-center gap-2">
        <ToolFileButton accept="image/*" multiple label={labels.add} onFiles={onFiles} />
        {allowFolder && hasText(folderLabel) ? (
          <ToolFileButton accept="image/*" directory label={folderLabel} onFiles={onFiles} />
        ) : null}
        <button type="button" className={iosChipButtonClassName} onClick={onClear}>
          {labels.clear}
        </button>
      </div>
      <IosFileDropZone label={labels.drop} onFiles={onFiles} />
    </div>
  );
}
