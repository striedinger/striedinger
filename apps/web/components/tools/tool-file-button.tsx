"use client";
import type * as React from "react";

import { cn } from "@workspace/ui/lib/utils";
import { useRef } from "react";

import { iosChipButtonClassName } from "../ios/ios-button-styles";

interface ToolFileButtonProps {
  readonly accept: string;
  readonly className?: string;
  readonly directory?: boolean;
  readonly label: string;
  readonly multiple?: boolean;
  readonly onFiles: (files: readonly File[]) => void;
}

export function ToolFileButton({
  accept,
  className,
  directory = false,
  label,
  multiple = false,
  onFiles,
}: ToolFileButtonProps): React.JSX.Element {
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <>
      <button
        type="button"
        className={cn(iosChipButtonClassName, className)}
        onClick={function openFileChooser() {
          inputRef.current?.click();
        }}
      >
        {label}
      </button>
      <input
        ref={inputRef}
        className="sr-only"
        type="file"
        accept={accept}
        multiple={multiple || directory}
        tabIndex={-1}
        aria-hidden="true"
        {...(directory ? { webkitdirectory: "" } : {})}
        onChange={function selectInputFiles<EventType extends React.ChangeEvent<HTMLInputElement>>(
          event: Readonly<EventType>,
        ) {
          const files = Array.from(event.currentTarget.files ?? []);
          event.currentTarget.value = "";
          if (files.length > 0) onFiles(files);
        }}
      />
    </>
  );
}
