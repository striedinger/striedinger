"use client";

import { Text } from "@workspace/ui/components/text";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosFileDropZone } from "../../../../../../components/ios/ios-file-drop-zone";
import { ToolFileButton } from "../../../../../../components/tools/tool-file-button";

interface ImageCollectionHeaderLabels {
  add: string;
  clear: string;
  drop: string;
  /** Such as "3 images", already formatted. */
  summary: string;
}

interface ImageCollectionHeaderProps {
  /** Lets a whole folder of images be chosen. */
  allowFolder?: boolean;
  folderLabel?: string;
  labels: ImageCollectionHeaderLabels;
  onClear: () => void;
  onFiles: (files: File[]) => void;
}

/** The count of images a tool holds, with buttons to add more or clear them, and a screen-wide drop target. */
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
        {allowFolder && folderLabel ? (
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
