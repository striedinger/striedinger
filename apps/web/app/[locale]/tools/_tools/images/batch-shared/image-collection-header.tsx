"use client";
import { Text } from "@workspace/ui/components/text";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosFileDropZone } from "../../../../../../components/ios/ios-file-drop-zone";
import { ToolFileButton } from "../../../../../../components/tools/tool-file-button";
import { hasText } from "../../../../../../lib/values";

interface ImageCollectionHeaderLabels {
  add: string;
  clear: string;
  drop: string;
  summary: string;
}

interface ImageCollectionHeaderProps {
  allowFolder?: boolean;
  folderLabel?: string;
  labels: ImageCollectionHeaderLabels;
  onClear: () => void;
  onFiles: (files: File[]) => void;
}

export function ImageCollectionHeader({
  allowFolder = false,
  folderLabel,
  labels,
  onClear,
  onFiles,
}: ImageCollectionHeaderProps) {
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
