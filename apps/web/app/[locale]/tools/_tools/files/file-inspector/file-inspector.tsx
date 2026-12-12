"use client";
import type * as React from "react";

import { DocIcon } from "@workspace/icons/doc-icon";
import { Text } from "@workspace/ui/components/text";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { FileInspectorMessageKey } from "./file-inspector-messages";

import { ToolFileButton } from "../../../../../../components/tools/tool-file-button";
import { ToolFilePicker } from "../../../../../../components/tools/tool-file-picker";
import { FileHashSection } from "./file-hash-section";
import { FileSummarySection } from "./file-summary-section";
import { HexViewer } from "./hex-viewer";

interface FileInspectorProps {
  readonly locale: string;
  readonly messages: ToolMessages<FileInspectorMessageKey>;
}

export function FileInspector({ locale, messages }: FileInspectorProps): React.JSX.Element {
  const [file, setFile] = useState<File | null>(null);

  function chooseFile(files: readonly File[]) {
    const [first] = files;
    if (first) setFile(first);
  }

  if (!file) {
    return (
      <ToolFilePicker
        accept="*/*"
        icon={<DocIcon />}
        labels={{
          choose: messages["Choose File"],
          description:
            messages["See what a file really is, read its metadata, and browse every byte."],
          drop: messages["Drop a file to inspect it"],
          note: messages["Your files stay on this device."],
          title: messages["Inspect a File"],
        }}
        onFiles={chooseFile}
      />
    );
  }

  const fileKey = `${file.name}-${file.lastModified}-${file.size}`;

  return (
    <>
      <div className="flex items-center justify-between gap-3 px-1">
        <Text
          as="p"
          numberOfLines={1}
          title={file.name}
          className="min-w-0 text-ios-body font-semibold text-ios-label"
        >
          {file.name}
        </Text>
        <ToolFileButton accept="*/*" label={messages["Choose Another"]} onFiles={chooseFile} />
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <FileSummarySection
          key={`summary-${fileKey}`}
          file={file}
          locale={locale}
          messages={messages}
        />
        <FileHashSection key={`hash-${fileKey}`} file={file} messages={messages} />
      </div>
      <HexViewer key={`hex-${fileKey}`} file={file} locale={locale} messages={messages} />
    </>
  );
}
