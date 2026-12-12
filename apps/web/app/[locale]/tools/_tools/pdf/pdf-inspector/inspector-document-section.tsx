"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { PdfInspection } from "./inspect-pdf";
import type { PdfPermissions } from "./pdf-encryption";
import type { PdfInspectorMessageKey } from "./pdf-inspector-messages";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosValueRow } from "../../../../../../components/ios/ios-value-row";
import { formatBytes } from "../../../../../../lib/format-bytes";
import { getDateTimeFormat } from "../../../../../../lib/intl-cache";
import { hasText } from "../../../../../../lib/values";

interface InspectorDocumentSectionProps {
  readonly inspection: PdfInspection;
  readonly locale: string;
  readonly messages: ToolMessages<PdfInspectorMessageKey>;
  readonly onSaveAttachment: (index: number, name: string) => void;
}

const permissionLabelKeys = [
  ["print", "Print"],
  ["printHighQuality", "Print at high resolution"],
  ["modify", "Change the document"],
  ["copy", "Copy text and images"],
  ["copyForAccessibility", "Copy text for accessibility"],
  ["annotate", "Add comments"],
  ["fillForms", "Fill in forms"],
  ["assemble", "Assemble pages"],
] as const satisfies ReadonlyArray<readonly [keyof PdfPermissions, PdfInspectorMessageKey]>;

export function InspectorDocumentSection<Props extends InspectorDocumentSectionProps>({
  inspection,
  locale,
  messages,
  onSaveAttachment,
}: Readonly<Props>): React.JSX.Element {
  const { annotations, attachments, document } = inspection;
  const dateFormat = getDateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });

  function yesNo(value: boolean) {
    return value ? messages.Yes : messages.No;
  }

  const infoRows: Array<[string, string | undefined]> = [
    [messages.Title, document.title],
    [messages.Author, document.author],
    [messages.Creator, document.creator],
    [messages.Producer, document.producer],
    [messages.Created, document.creationDate && dateFormat.format(document.creationDate)],
    [messages.Modified, document.modificationDate && dateFormat.format(document.modificationDate)],
  ];

  return (
    <>
      <IosListSection className="px-0" header={messages.Document}>
        <IosValueRow label={messages["PDF version"]} value={document.version || "—"} />
        <IosValueRow label={messages["Page count"]} value={String(document.pageCount)} />
        <IosValueRow
          label={messages.Encryption}
          value={document.encryption?.method ?? messages["Not encrypted"]}
          status={document.encryption ? "warning" : undefined}
        />
        <IosValueRow label={messages["Tagged for accessibility"]} value={yesNo(document.tagged)} />
        <IosValueRow label={messages["Fast Web View"]} value={yesNo(document.linearized)} />
        <IosValueRow label={messages.Bookmarks} value={yesNo(document.hasOutline)} />
        <IosValueRow label={messages["Form fields"]} value={String(document.formFieldCount)} />
        {document.hasXfa ? <IosValueRow label={messages["XFA form"]} value={messages.Yes} /> : null}
        <IosValueRow
          label={messages["JavaScript actions"]}
          value={String(document.javaScriptActionCount)}
          status={document.javaScriptActionCount > 0 ? "warning" : undefined}
        />
        {infoRows.map(function renderInfoRow([label, value]: readonly [
          string,
          string | undefined,
        ]) {
          return hasText(value) ? <IosValueRow key={label} label={label} value={value} /> : null;
        })}
      </IosListSection>
      {document.encryption ? (
        <IosListSection className="px-0" header={messages["Allowed Actions"]}>
          {permissionLabelKeys.map(function renderPermission([permission, labelKey]) {
            const allowed = document.encryption?.permissions[permission] ?? true;
            return (
              <IosValueRow
                key={permission}
                label={messages[labelKey]}
                value={allowed ? messages.Allowed : messages["Not allowed"]}
                status={allowed ? "positive" : "negative"}
              />
            );
          })}
        </IosListSection>
      ) : null}
      {annotations.length > 0 ? (
        <IosListSection className="px-0" header={messages.Annotations}>
          {annotations.map(function renderAnnotation(annotation) {
            return (
              <IosValueRow
                key={annotation.name}
                label={annotation.name}
                value={String(annotation.count)}
              />
            );
          })}
        </IosListSection>
      ) : null}
      {attachments.length > 0 ? (
        <IosListSection className="px-0" header={messages.Attachments}>
          {attachments.map(function renderAttachment(attachment, index) {
            const detail = [
              attachment.size === undefined ? undefined : formatBytes(attachment.size),
              attachment.mimeType,
              attachment.description,
            ]
              .filter(Boolean)
              .join(" · ");
            return (
              <li
                key={attachment.id}
                className="relative flex min-h-11 items-center gap-3 px-4 py-2 not-last:after:absolute not-last:after:right-0 not-last:after:bottom-0 not-last:after:left-4 not-last:after:h-px not-last:after:scale-y-50 not-last:after:bg-ios-separator"
              >
                <span className="flex min-w-0 flex-1 flex-col">
                  <Text as="span" numberOfLines={1} className="text-ios-body text-ios-label">
                    {attachment.name}
                  </Text>
                  {detail ? (
                    <Text as="span" className="text-ios-footnote text-ios-secondary-label">
                      {detail}
                    </Text>
                  ) : null}
                </span>
                <button
                  type="button"
                  className={iosChipButtonClassName}
                  onClick={function saveAttachment() {
                    onSaveAttachment(index, attachment.name);
                  }}
                >
                  {messages.Save}
                </button>
              </li>
            );
          })}
        </IosListSection>
      ) : null}
    </>
  );
}
