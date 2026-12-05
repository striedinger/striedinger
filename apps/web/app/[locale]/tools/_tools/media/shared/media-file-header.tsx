import type { ReactNode } from "react";

import { Text } from "@workspace/ui/components/text";

import { ToolFileButton } from "../../../../../../components/tools/tool-file-button";
import { formatBytes } from "../../../../../../lib/format-bytes";

interface MediaFileHeaderProps {
  accept: string;
  chooseLabel: string;
  /** Extra details after the size, such as the duration. */
  detail?: ReactNode;
  file: File;
  onFiles: (files: File[]) => void;
}

/** The open file's name and size with a button to choose another. */
export function MediaFileHeader({
  accept,
  chooseLabel,
  detail,
  file,
  onFiles,
}: MediaFileHeaderProps) {
  return (
    <div className="flex items-center justify-between gap-3 px-4">
      <div className="flex min-w-0 flex-col">
        <Text className="truncate text-ios-body font-semibold text-ios-label">{file.name}</Text>
        <Text className="text-ios-footnote text-ios-secondary-label tabular-nums">
          {formatBytes(file.size)}
          {detail === undefined ? null : <> · {detail}</>}
        </Text>
      </div>
      <ToolFileButton accept={accept} label={chooseLabel} onFiles={onFiles} className="shrink-0" />
    </div>
  );
}
