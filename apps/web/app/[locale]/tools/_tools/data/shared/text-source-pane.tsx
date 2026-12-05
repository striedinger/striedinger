"use client";

import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useState } from "react";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosFileDropZone } from "../../../../../../components/ios/ios-file-drop-zone";
import { ToolFileButton } from "../../../../../../components/tools/tool-file-button";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolTextPane } from "../../../../../../components/tools/tool-text-pane";
import { formatBytes } from "../../../../../../lib/format-bytes";

export interface TextSourceLabels {
  clear: string;
  drop: string;
  open: string;
  placeholder: string;
  sample: string;
  /** `{size}` is the largest file the pane reads. */
  tooLarge: string;
  unreadable: string;
}

interface TextSourcePaneProps {
  /** The file chooser's filter, such as `.csv,.tsv,text/csv`. */
  accept: string;
  /** A problem with the text, shown in red in place of the footer. */
  error?: string | undefined;
  footer?: string | undefined;
  heading: string;
  labels: TextSourceLabels;
  maximumBytes: number;
  onChange: (text: string) => void;
  /** Called with the chosen file's name, so outputs can be named after it. */
  onFileName?: (fileName: string) => void;
  sample: string;
  size?: "lg" | "md" | "sm";
  value: string;
}

/** A text input that also opens or accepts a dropped file and can load a sample. */
export function TextSourcePane({
  accept,
  error,
  footer,
  heading,
  labels,
  maximumBytes,
  onChange,
  onFileName,
  sample,
  size = "md",
  value,
}: TextSourcePaneProps) {
  const [fileError, setFileError] = useState<string | undefined>(undefined);
  const problem = fileError ?? error;

  async function readFile(file: File | undefined) {
    if (!file) return;
    if (file.size > maximumBytes) {
      setFileError(formatMessage(labels.tooLarge, { size: formatBytes(maximumBytes) }));
      return;
    }
    try {
      onChange(await file.text());
      onFileName?.(file.name);
      setFileError(undefined);
    } catch {
      setFileError(labels.unreadable);
    }
  }

  function handleFiles(files: File[]) {
    void readFile(files[0]);
  }

  return (
    <>
      <ToolTextPane
        heading={heading}
        value={value}
        placeholder={labels.placeholder}
        monospace
        invalid={error !== undefined}
        size={size}
        onChange={function updateText(text) {
          setFileError(undefined);
          onChange(text);
        }}
        action={
          <span className="flex items-center gap-2">
            {value ? (
              <button
                type="button"
                className={iosChipButtonClassName}
                onClick={function clearText() {
                  onChange("");
                  setFileError(undefined);
                }}
              >
                {labels.clear}
              </button>
            ) : (
              <button
                type="button"
                className={iosChipButtonClassName}
                onClick={function loadSample() {
                  onChange(sample);
                }}
              >
                {labels.sample}
              </button>
            )}
            <ToolFileButton accept={accept} label={labels.open} onFiles={handleFiles} />
          </span>
        }
        footer={
          problem || footer ? (
            <Text
              aria-live="polite"
              className={cn(
                "text-ios-footnote",
                problem ? "text-ios-red" : "text-ios-secondary-label",
              )}
            >
              {problem ?? footer}
            </Text>
          ) : undefined
        }
      />
      <IosFileDropZone label={labels.drop} onFiles={handleFiles} />
    </>
  );
}
