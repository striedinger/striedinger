"use client";
import type * as React from "react";
import type { ReactNode } from "react";

import { PlusIcon } from "@workspace/icons/plus-icon";
import { Text } from "@workspace/ui/components/text";
import { useRef } from "react";

import { filterAcceptedFiles } from "../../lib/tools/accepted-files";
import { IosContentUnavailable } from "../ios/ios-content-unavailable";
import { IosFileDropZone } from "../ios/ios-file-drop-zone";

export interface ToolFilePickerLabels {
  readonly choose: string;
  readonly description: string;
  readonly drop: string;
  readonly note: string;
  readonly title: string;
}

interface ToolFilePickerProps {
  readonly accept: string;
  readonly icon: ReactNode;
  readonly labels: ToolFilePickerLabels;
  readonly multiple?: boolean;
  readonly onFiles: (files: readonly File[]) => void;
}

export function ToolFilePicker<Props extends ToolFilePickerProps>({
  accept,
  icon,
  labels,
  multiple = false,
  onFiles,
}: Readonly<Props>): React.JSX.Element {
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <div className="flex flex-col pt-2">
      <div className="flex flex-col items-center rounded-ios-2xl border-2 border-dashed border-ios-separator bg-ios-grouped-cell pb-10">
        <IosContentUnavailable
          className="px-6 pt-12 pb-6"
          icon={icon}
          title={labels.title}
          description={labels.description}
        />
        <button
          type="button"
          className="flex h-11 items-center gap-1.5 rounded-full bg-ios-tint px-5 text-ios-body font-semibold text-white shadow-ios-button outline-none select-none focus-visible:ring-2 focus-visible:ring-ios-tint/50 active:scale-[0.97] motion-reduce:transition-none [&_svg]:size-4.5"
          onClick={function openFileChooser() {
            inputRef.current?.click();
          }}
        >
          <PlusIcon aria-hidden="true" strokeWidth={2.8} />
          {labels.choose}
        </button>
      </div>
      <Text className="px-5 pt-2 text-ios-footnote text-ios-secondary-label">{labels.note}</Text>
      <IosFileDropZone
        label={labels.drop}
        onFiles={function receiveDroppedFiles(droppedFiles) {
          const files = filterAcceptedFiles(droppedFiles, accept);
          if (files.length > 0) onFiles(multiple ? files : files.slice(0, 1));
        }}
      />
      <input
        ref={inputRef}
        className="sr-only"
        type="file"
        accept={accept}
        multiple={multiple}
        tabIndex={-1}
        aria-hidden="true"
        onChange={function selectInputFiles<EventType extends React.ChangeEvent<HTMLInputElement>>(
          event: Readonly<EventType>,
        ) {
          const files = Array.from(event.currentTarget.files ?? []);
          event.currentTarget.value = "";
          if (files.length > 0) onFiles(files);
        }}
      />
    </div>
  );
}
