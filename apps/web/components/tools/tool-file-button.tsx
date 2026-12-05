"use client";

import { cn } from "@workspace/ui/lib/utils";
import { useRef } from "react";

import { iosChipButtonClassName } from "../ios/ios-button-styles";

interface ToolFileButtonProps {
  accept: string;
  className?: string;
  /** Lets folders be chosen, where the browser supports it. */
  directory?: boolean;
  label: string;
  multiple?: boolean;
  onFiles: (files: File[]) => void;
}

/** A capsule button that opens the file chooser, such as "Add Images" or "Choose Another". */
export function ToolFileButton({
  accept,
  className,
  directory = false,
  label,
  multiple = false,
  onFiles,
}: ToolFileButtonProps) {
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
        onChange={function selectInputFiles(event) {
          const files = Array.from(event.currentTarget.files ?? []);
          event.currentTarget.value = "";
          if (files.length > 0) onFiles(files);
        }}
      />
    </>
  );
}
