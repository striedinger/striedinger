"use client";

import { DocIcon } from "@workspace/icons/doc-icon";
import { LockIcon } from "@workspace/icons/lock-icon";
import { Text } from "@workspace/ui/components/text";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { PdfSourceMessageKey } from "./pdf-source-messages";
import type { usePdfSource } from "./use-pdf-source";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosFileDropZone } from "../../../../../../components/ios/ios-file-drop-zone";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolFileButton } from "../../../../../../components/tools/tool-file-button";
import { ToolFilePicker } from "../../../../../../components/tools/tool-file-picker";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { formatBytes } from "../../../../../../lib/format-bytes";

interface PdfSourceSectionProps {
  /** Shown in the empty state; defaults to a generic prompt. */
  description?: string;
  disabled?: boolean;
  /** Shown instead of the default heading, such as "Original" when comparing two files. */
  heading?: string;
  messages: ToolMessages<PdfSourceMessageKey>;
  pdf: ReturnType<typeof usePdfSource>;
  /** Lets files be dropped anywhere on the screen. Turn off when a screen has two pickers. */
  screenDrop?: boolean;
}

/**
 * The file area of a PDF tool: the empty-state picker, then the chosen file with its page
 * count, a password prompt for encrypted documents, and open errors.
 */
export function PdfSourceSection({
  description,
  disabled = false,
  heading,
  messages,
  pdf,
  screenDrop = true,
}: PdfSourceSectionProps) {
  const [password, setPassword] = useState("");

  if (!pdf.file && !screenDrop) {
    return (
      <IosListSection className="px-0" header={heading}>
        <li className="flex min-h-16 items-center gap-3 px-4 py-2.5">
          <span
            aria-hidden="true"
            className="flex size-9 shrink-0 items-center justify-center rounded-ios-md bg-ios-fill text-ios-secondary-label [&_svg]:size-5"
          >
            <DocIcon />
          </span>
          <Text as="span" className="min-w-0 flex-1 text-ios-body text-ios-secondary-label">
            {messages["Open a PDF"]}
          </Text>
          <ToolFileButton
            accept=".pdf,application/pdf"
            label={messages["Choose PDF"]}
            onFiles={pdf.selectFiles}
          />
        </li>
      </IosListSection>
    );
  }

  if (!pdf.file) {
    return (
      <ToolFilePicker
        accept=".pdf,application/pdf"
        icon={<DocIcon />}
        labels={{
          choose: messages["Choose PDF"],
          description: description ?? messages["Choose a PDF or drop it anywhere on this screen."],
          drop: messages["Drop the PDF to open it"],
          note: messages["Your files stay on this device."],
          title: heading ?? messages["Open a PDF"],
        }}
        onFiles={pdf.selectFiles}
      />
    );
  }

  const pageCount = pdf.source?.pageCount;
  const details = [
    formatBytes(pdf.file.size),
    pageCount === undefined
      ? pdf.isLoading
        ? messages["Opening…"]
        : ""
      : pageCount === 1
        ? messages["1 page"]
        : formatMessage(messages["{count} pages"], { count: pageCount }),
  ]
    .filter(Boolean)
    .join(" · ");
  const needsPassword = pdf.problem === "password" || pdf.problem === "wrong-password";

  return (
    <div className="flex flex-col gap-2">
      <IosListSection className="px-0" header={heading}>
        <li className="flex min-h-16 items-center gap-3 px-4 py-2.5">
          <span
            aria-hidden="true"
            className="flex size-9 shrink-0 items-center justify-center rounded-ios-md bg-ios-tint text-white [&_svg]:size-5"
          >
            {needsPassword ? <LockIcon /> : <DocIcon />}
          </span>
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <Text
              as="span"
              numberOfLines={1}
              title={pdf.file.name}
              className="text-ios-body text-ios-label"
            >
              {pdf.file.name}
            </Text>
            <Text
              as="span"
              aria-live="polite"
              className="text-ios-footnote text-ios-secondary-label tabular-nums"
            >
              {details}
            </Text>
          </span>
          {disabled ? null : (
            <ToolFileButton
              accept=".pdf,application/pdf"
              label={messages["Choose Another"]}
              onFiles={function chooseAnother(files) {
                setPassword("");
                pdf.selectFiles(files);
              }}
            />
          )}
        </li>
      </IosListSection>
      {needsPassword ? (
        <form
          className="flex flex-col gap-2"
          onSubmit={function submitPassword(event) {
            event.preventDefault();
            pdf.submitPassword(password);
          }}
        >
          <IosListSection
            className="px-0"
            footer={
              pdf.problem === "wrong-password" ? (
                <span role="alert" className="text-ios-red">
                  {messages["That password is incorrect. Try again."]}
                </span>
              ) : (
                messages["This PDF is protected. Enter its password to open it."]
              )
            }
          >
            <ToolTextInputRow
              label={messages.Password}
              type="password"
              value={password}
              onChange={setPassword}
            />
          </IosListSection>
          <button
            type="submit"
            disabled={pdf.isLoading || !password}
            className={`${iosChipButtonClassName} h-9 self-end`}
          >
            {messages.Unlock}
          </button>
        </form>
      ) : null}
      {pdf.problem === "too-large" || pdf.problem === "unreadable" ? (
        <Text role="alert" className="px-5 text-ios-footnote text-ios-red">
          {pdf.problem === "too-large"
            ? messages["This PDF is too large to open here."]
            : messages["This file could not be read."]}
        </Text>
      ) : null}
      {screenDrop && !disabled ? (
        <IosFileDropZone label={messages["Drop the PDF to open it"]} onFiles={pdf.selectFiles} />
      ) : null}
    </div>
  );
}
