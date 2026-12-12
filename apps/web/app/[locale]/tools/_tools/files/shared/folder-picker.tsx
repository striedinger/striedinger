"use client";
import type * as React from "react";
import type { ReactNode } from "react";

import { FolderIcon } from "@workspace/icons/folder-icon";
import { PlusIcon } from "@workspace/icons/plus-icon";
import { Text } from "@workspace/ui/components/text";
import { useRef } from "react";

import type { PickedTree } from "./picked-file";

import { IosContentUnavailable } from "../../../../../../components/ios/ios-content-unavailable";
import { FolderDropZone } from "./folder-drop-zone";
import { toPickedFiles } from "./picked-file";

interface FolderPickerLabels {
  readonly chooseFiles: string;
  readonly chooseFolder: string;
  readonly description: string;
  readonly drop: string;
  readonly note: string;
  readonly title: string;
}

interface FolderPickerProps {
  readonly icon: ReactNode;
  readonly labels: FolderPickerLabels;
  readonly onPick: <TreeType extends PickedTree>(tree: Readonly<TreeType>) => void;
  readonly primary?: "files" | "folder";
}

const primaryButtonClassName =
  "flex h-11 items-center gap-1.5 rounded-full bg-ios-tint px-5 text-ios-body font-semibold text-white shadow-ios-button outline-none select-none focus-visible:ring-2 focus-visible:ring-ios-tint/50 active:scale-[0.97] motion-reduce:transition-none [&_svg]:size-4.5";

const secondaryButtonClassName =
  "flex h-11 items-center gap-1.5 rounded-full px-5 text-ios-body font-semibold text-ios-tint outline-none select-none focus-visible:ring-2 focus-visible:ring-ios-tint/50 active:opacity-60 [&_svg]:size-4.5";

export function FolderPicker<Props extends FolderPickerProps>({
  icon,
  labels,
  onPick,
  primary = "files",
}: Readonly<Props>): React.JSX.Element {
  const filesInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);

  function pickFromInput<Input extends HTMLInputElement>(input: Readonly<Input>) {
    const files = Array.from(input.files ?? []);
    Object.assign(input, { value: "" });
    if (files.length > 0) onPick({ emptyFolders: [], files: toPickedFiles(files) });
  }

  const filesButton = (
    <button
      key="files"
      type="button"
      className={primary === "files" ? primaryButtonClassName : secondaryButtonClassName}
      onClick={function openFileChooser() {
        filesInputRef.current?.click();
      }}
    >
      <PlusIcon aria-hidden="true" strokeWidth={2.8} />
      {labels.chooseFiles}
    </button>
  );
  const folderButton = (
    <button
      key="folder"
      type="button"
      className={primary === "folder" ? primaryButtonClassName : secondaryButtonClassName}
      onClick={function openFolderChooser() {
        folderInputRef.current?.click();
      }}
    >
      <FolderIcon aria-hidden="true" />
      {labels.chooseFolder}
    </button>
  );

  return (
    <div className="flex flex-col pt-2">
      <div className="flex flex-col items-center gap-2 rounded-ios-2xl border-2 border-dashed border-ios-separator bg-ios-grouped-cell pb-8">
        <IosContentUnavailable
          className="px-6 pt-12 pb-4"
          icon={icon}
          title={labels.title}
          description={labels.description}
        />
        <div className="flex flex-wrap items-center justify-center gap-2 px-4">
          {primary === "files" ? [filesButton, folderButton] : [folderButton, filesButton]}
        </div>
      </div>
      <Text className="px-5 pt-2 text-ios-footnote text-ios-secondary-label">{labels.note}</Text>
      <FolderDropZone label={labels.drop} onDrop={onPick} />
      <input
        ref={filesInputRef}
        className="sr-only"
        type="file"
        multiple
        tabIndex={-1}
        aria-hidden="true"
        onChange={function selectFiles<EventType extends React.ChangeEvent<HTMLInputElement>>(
          event: Readonly<EventType>,
        ) {
          pickFromInput(event.currentTarget);
        }}
      />
      <input
        ref={folderInputRef}
        className="sr-only"
        type="file"
        multiple
        tabIndex={-1}
        aria-hidden="true"
        {...{ webkitdirectory: "" }}
        onChange={function selectFolder<EventType extends React.ChangeEvent<HTMLInputElement>>(
          event: Readonly<EventType>,
        ) {
          pickFromInput(event.currentTarget);
        }}
      />
    </div>
  );
}
