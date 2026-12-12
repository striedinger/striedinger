"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useState } from "react";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosFileDropZone } from "../../../../../../components/ios/ios-file-drop-zone";
import { ToolFileButton } from "../../../../../../components/tools/tool-file-button";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolTextPane } from "../../../../../../components/tools/tool-text-pane";
import { formatBytes } from "../../../../../../lib/format-bytes";
import { hasText } from "../../../../../../lib/values";

export interface TextSourceLabels {
  readonly clear: string;
  readonly drop: string;
  readonly open: string;
  readonly placeholder: string;
  readonly sample: string;
  readonly tooLarge: string;
  readonly unreadable: string;
}

interface TextSourcePaneProps {
  readonly accept: string;
  readonly error?: string | undefined;
  readonly footer?: string | undefined;
  readonly heading: string;
  readonly labels: TextSourceLabels;
  readonly maximumBytes: number;
  readonly onChange: (text: string) => void;
  readonly onFileName?: (fileName: string) => void;
  readonly sample: string;
  readonly size?: "lg" | "md" | "sm";
  readonly value: string;
}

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
}: TextSourcePaneProps): React.JSX.Element {
  const [fileError, setFileError] = useState<string | undefined>();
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

  function handleFiles(files: readonly File[]) {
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
          hasText(problem) || hasText(footer) ? (
            <Text
              aria-live="polite"
              className={cn(
                "text-ios-footnote",
                hasText(problem) ? "text-ios-red" : "text-ios-secondary-label",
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
