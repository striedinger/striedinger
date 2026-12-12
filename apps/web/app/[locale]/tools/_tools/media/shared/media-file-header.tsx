import type * as React from "react";
import type { ReactNode } from "react";

import { Text } from "@workspace/ui/components/text";

import { ToolFileButton } from "../../../../../../components/tools/tool-file-button";
import { formatBytes } from "../../../../../../lib/format-bytes";

interface MediaFileHeaderProps {
  readonly accept: string;
  readonly chooseLabel: string;
  readonly detail?: ReactNode;
  readonly file: File;
  readonly onFiles: (files: readonly File[]) => void;
}

export function MediaFileHeader<Props extends MediaFileHeaderProps>({
  accept,
  chooseLabel,
  detail,
  file,
  onFiles,
}: Readonly<Props>): React.JSX.Element {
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
