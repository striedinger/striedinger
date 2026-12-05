import { ArrowUpRightIcon } from "@workspace/icons/arrow-up-right-icon";
import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { ScanContent } from "./classify-scan";
import type { QrScannerMessageKey } from "./qr-scanner-messages";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosValueRow } from "../../../../../../components/ios/ios-value-row";
import { ToolCopyButton } from "../../../../../../components/tools/tool-copy-button";
import { ToolCopyValueRow } from "../../../../../../components/tools/tool-copy-value-row";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { formatBarcodeName } from "./decode-codes";

export interface ScanResult {
  content: ScanContent;
  format: string;
  id: string;
  rawValue: string;
}

interface ScanResultCardProps {
  messages: ToolMessages<QrScannerMessageKey>;
  result: ScanResult;
}

const kindLabelKeys = {
  url: "Link",
  wifi: "Wi-Fi",
  contact: "Contact",
  email: "Email",
  phone: "Phone",
  sms: "SMS",
  geo: "Location",
  event: "Event",
  text: "Text",
} as const satisfies Record<ScanContent["kind"], QrScannerMessageKey>;

interface DetailRow {
  copyable?: boolean;
  label: string;
  value: string;
}

function getDetailRows(
  content: ScanContent,
  messages: ToolMessages<QrScannerMessageKey>,
): DetailRow[] {
  switch (content.kind) {
    case "wifi":
      return [
        { label: messages["Network name"], value: content.ssid, copyable: true },
        {
          label: messages.Security,
          value: content.security === "nopass" ? messages.No : content.security,
        },
        ...(content.password
          ? [{ label: messages.Password, value: content.password, copyable: true }]
          : []),
        { label: messages["Hidden network"], value: content.hidden ? messages.Yes : messages.No },
      ];
    case "contact":
      return [
        { label: messages.Name, value: content.contact.name },
        { label: messages.Organization, value: content.contact.organization },
        { label: messages["Job title"], value: content.contact.title },
        ...content.contact.phones.map(function phoneRow(phone) {
          return { label: messages["Phone number"], value: phone, copyable: true };
        }),
        ...content.contact.emails.map(function emailRow(email) {
          return { label: messages.Email, value: email, copyable: true };
        }),
        ...content.contact.urls.map(function urlRow(url) {
          return { label: messages.Website, value: url, copyable: true };
        }),
        ...content.contact.addresses.map(function addressRow(address) {
          return { label: messages.Address, value: address, copyable: true };
        }),
      ].filter(hasValue);
    case "email":
      return [
        { label: messages.To, value: content.address, copyable: true },
        { label: messages.Subject, value: content.subject },
        { label: messages.Message, value: content.body },
      ].filter(hasValue);
    case "phone":
      return [{ label: messages["Phone number"], value: content.number, copyable: true }];
    case "sms":
      return [
        { label: messages["Phone number"], value: content.number, copyable: true },
        { label: messages.Message, value: content.message },
      ].filter(hasValue);
    case "geo":
      return [
        { label: messages.Latitude, value: String(content.latitude), copyable: true },
        { label: messages.Longitude, value: String(content.longitude), copyable: true },
      ];
    case "event":
      return [
        { label: messages.Title, value: content.summary },
        { label: messages.Starts, value: content.start },
        { label: messages.Location, value: content.location },
      ].filter(hasValue);
    case "url":
    case "text":
      return [];
  }
}

function hasValue(row: DetailRow) {
  return row.value !== "";
}

/** One scanned code with the fields it holds. Links are shown, never opened automatically. */
export function ScanResultCard({ messages, result }: ScanResultCardProps) {
  const { content } = result;
  const rows = getDetailRows(content, messages);

  return (
    <section className="flex flex-col gap-2 rounded-ios-xl bg-ios-grouped-cell p-4">
      <div className="flex items-center justify-between gap-3">
        <Text as="h3" className="text-ios-subheadline font-semibold text-ios-secondary-label">
          {`${messages[kindLabelKeys[content.kind]]} · ${formatBarcodeName(result.format)}`}
        </Text>
        <ToolCopyButton
          label={messages.Copy}
          copiedLabel={messages.Copied}
          value={result.rawValue}
        />
      </div>
      <Text
        family={content.kind === "text" || content.kind === "url" ? undefined : "mono"}
        className={cn(
          "max-h-40 overflow-y-auto wrap-anywhere whitespace-pre-wrap text-ios-label",
          content.kind === "text" || content.kind === "url" ? "text-ios-body" : "text-ios-footnote",
        )}
      >
        {result.rawValue}
      </Text>
      {rows.length > 0 ? (
        <IosListSection className="px-0" listClassName="bg-ios-grouped-background">
          {rows.map(function renderRow(row, index) {
            const key = `${row.label}-${String(index)}`;
            return row.copyable ? (
              <ToolCopyValueRow
                key={key}
                label={row.label}
                value={row.value}
                copyLabel={messages.Copy}
                copiedLabel={messages.Copied}
              />
            ) : (
              <IosValueRow key={key} label={row.label} value={row.value} />
            );
          })}
        </IosListSection>
      ) : null}
      {content.kind === "url" ? (
        <>
          <Text className="text-ios-footnote text-ios-secondary-label">
            {formatMessage(
              messages[
                "Links are never opened for you. Check that you trust {host} before opening it."
              ],
              { host: content.host },
            )}
          </Text>
          <a
            href={content.url}
            target="_blank"
            rel="noopener noreferrer nofollow"
            className={cn(iosChipButtonClassName, "gap-1.5 self-start [&_svg]:size-4")}
          >
            {messages["Open Link"]}
            <ArrowUpRightIcon aria-hidden="true" />
          </a>
        </>
      ) : null}
    </section>
  );
}
